import { Types } from "mongoose";
import { Agent } from "@/infrastructure/db/models/Agent";
import { Organization } from "@/infrastructure/db/models/Organization";
import { Setting } from "@/infrastructure/db/models/Setting";
import { isAdminOnlyKey } from "@/shared/lib/constants/admin-settings";
import { clearChannelStatusCache } from "@/modules/settings/application/channel-status.service";

/**
 * One key setup per account (organization).
 *
 * Provider keys, numbers, models and channel switches - everything the platform
 * admin sets up (admin-only keys) - are the same in every workspace of an
 * account. They stay stored per workspace (so every reader keeps working), and
 * saving them in any workspace copies them to all the others.
 *
 * What stays per workspace: business data (playbook, leads, voice pick, calling
 * hours chosen by the customer…) and a few technical ids tied to one workspace.
 */
const PER_WORKSPACE_KEYS = new Set<string>([
  "plivoInboundAppId", // the Plivo application points at one workspace's URL
]);

export function isAccountSetupKey(key: string): boolean {
  return isAdminOnlyKey(key) && !PER_WORKSPACE_KEYS.has(key);
}

async function orgOf(agentId: string | Types.ObjectId) {
  const agent = await Agent.findById(agentId).select("organizationId").lean();
  if (!agent?.organizationId) return null;
  return Organization.findById(agent.organizationId).select("sharedSetup").lean();
}

async function siblingsOf(orgId: Types.ObjectId | string, except: string) {
  const rows = await Agent.find({ organizationId: orgId, deletedAt: null, _id: { $ne: except } }).select("_id").lean();
  return rows.map((r) => String(r._id));
}

/** Copy this workspace's account keys to every other workspace (exactly: missing keys are removed). */
async function copySetup(fromAgentId: string, toAgentIds: string[]): Promise<number> {
  if (!toAgentIds.length) return 0;
  const rows = (await Setting.find({ agentId: fromAgentId }).lean()).filter((r) => isAccountSetupKey(r.key));
  const keys = rows.map((r) => r.key);
  const ops: Parameters<typeof Setting.bulkWrite>[0] = [];
  for (const to of toAgentIds) {
    const oid = new Types.ObjectId(to);
    for (const r of rows) {
      ops.push({ updateOne: { filter: { agentId: oid, key: r.key }, update: { $set: { value: r.value } }, upsert: true } });
    }
  }
  if (ops.length) await Setting.bulkWrite(ops);
  // Keys the source doesn't have must not linger elsewhere (that's how setups drift apart).
  const stale = await Setting.find({ agentId: { $in: toAgentIds.map((id) => new Types.ObjectId(id)) }, key: { $nin: keys } }).select("_id key").lean();
  const remove = stale.filter((r) => isAccountSetupKey(r.key)).map((r) => r._id);
  if (remove.length) await Setting.deleteMany({ _id: { $in: remove } });
  toAgentIds.forEach((id) => clearChannelStatusCache(id));
  return toAgentIds.length;
}

/**
 * Call after any account key was saved in `agentId`. Copies to the sibling
 * workspaces when the account shares one setup. An account with one workspace
 * is marked shared on its first save, so later workspaces inherit it.
 * Never throws.
 */
export async function shareAccountSetup(agentId: string, changedKeys?: string[]): Promise<void> {
  try {
    if (changedKeys && !changedKeys.some(isAccountSetupKey)) return;
    const org = await orgOf(agentId);
    if (!org) return;
    const siblings = await siblingsOf(org._id, agentId);
    if (org.sharedSetup === undefined && siblings.length === 0) {
      await Organization.updateOne({ _id: org._id }, { $set: { sharedSetup: true } });
      return;
    }
    if (!org.sharedSetup) return;
    await copySetup(agentId, siblings);
  } catch (err) {
    console.error("[Account setup] couldn't share keys:", err instanceof Error ? err.message : err);
  }
}

/** Admin: use this workspace's keys for the whole account from now on. */
export async function useSetupForWholeAccount(agentId: string): Promise<{ workspaces: number }> {
  const org = await orgOf(agentId);
  if (!org) throw new Error("This workspace isn't part of an account.");
  const siblings = await siblingsOf(org._id, agentId);
  await copySetup(agentId, siblings);
  await Organization.updateOne({ _id: org._id }, { $set: { sharedSetup: true } });
  return { workspaces: siblings.length + 1 };
}

/** New workspace in a shared account: start with the account's keys. */
export async function inheritAccountSetup(newAgentId: string): Promise<void> {
  const org = await orgOf(newAgentId);
  if (!org?.sharedSetup) return;
  const [source] = await siblingsOf(org._id, newAgentId);
  if (source) await copySetup(source, [newAgentId]);
}

/** Do all workspaces of the account have the same keys right now? */
export async function accountSetupStatus(orgId: string): Promise<{ shared: boolean; same: boolean; differs: string[] }> {
  const org = await Organization.findById(orgId).select("sharedSetup").lean();
  const ids = (await Agent.find({ organizationId: orgId, deletedAt: null }).select("_id").lean()).map((a) => String(a._id));
  const rows = (await Setting.find({ agentId: { $in: ids.map((i) => new Types.ObjectId(i)) } }).select("agentId key value").lean())
    .filter((r) => isAccountSetupKey(r.key));
  const byWs = new Map<string, Map<string, string>>();
  for (const id of ids) byWs.set(id, new Map());
  for (const r of rows) byWs.get(String(r.agentId))?.set(r.key, r.value);
  const allKeys = new Set(rows.map((r) => r.key));
  const differs: string[] = [];
  for (const k of allKeys) {
    const vals = new Set(ids.map((id) => byWs.get(id)?.get(k) ?? ""));
    if (vals.size > 1) differs.push(k);
  }
  return { shared: !!org?.sharedSetup, same: differs.length === 0, differs };
}
