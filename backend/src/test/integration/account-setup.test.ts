import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Types } from "mongoose";
import { startTestMongo, stopTestMongo, clearDatabase } from "../mongo";

beforeAll(async () => { await startTestMongo(); }, 60_000);
afterAll(async () => { await stopTestMongo(); }, 60_000);

const ENV = {
  ELEVENLABS_API_KEY: "platform-eleven-key",
  ELEVENLABS_AGENT_ID: "agent_platform",
  PLIVO_AUTH_ID: "MAPLATFORM",
  PLIVO_AUTH_TOKEN: "p".repeat(40),
  PLIVO_FROM_NUMBER: "+910000000000",
};

beforeEach(async () => {
  await clearDatabase();
  Object.assign(process.env, ENV);
  delete process.env.ALLOW_ENV_CREDENTIALS_FOR_ALL;
  const { clearPlatformCredentialCache } = await import("@/modules/settings/application/platform-credentials");
  clearPlatformCredentialCache();
});

async function account(opts: { platform?: boolean; shared?: boolean; workspaces?: number } = {}) {
  const { Organization } = await import("@/infrastructure/db/models/Organization");
  const { Agent } = await import("@/infrastructure/db/models/Agent");
  const org = await Organization.create({
    name: "Acme", ownerUserId: new Types.ObjectId(), usesPlatformCredentials: !!opts.platform,
    ...(opts.shared !== undefined ? { sharedSetup: opts.shared } : {}),
  });
  const ids: string[] = [];
  for (let i = 0; i < (opts.workspaces ?? 2); i++) {
    ids.push(String((await Agent.create({ name: `WS ${i}`, organizationId: org._id, status: "active" }))._id));
  }
  return { orgId: String(org._id), ids };
}

async function put(agentId: string, values: Record<string, string>) {
  const { Setting } = await import("@/infrastructure/db/models/Setting");
  await Setting.bulkWrite(Object.entries(values).map(([key, value]) => ({
    updateOne: { filter: { agentId: new Types.ObjectId(agentId), key }, update: { $set: { value } }, upsert: true },
  })));
}

async function get(agentId: string): Promise<Record<string, string>> {
  const { Setting } = await import("@/infrastructure/db/models/Setting");
  const rows = await Setting.find({ agentId }).lean();
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

describe("platform keys only when allowed, never mixed", () => {
  it("switch Off: the platform's keys are never used", async () => {
    const { ids } = await account({ platform: false, workspaces: 1 });
    const { getVoiceConfig } = await import("@/modules/settings/application/settings.service");
    const cfg = await getVoiceConfig(ids[0]);
    expect(cfg.elevenLabsApiKey).toBe("");
    expect(cfg.plivoAuthId).toBe("");
    expect(cfg.callerPhone).toBe("");
  });

  it("switch On and nothing saved: the platform's keys are used as a pair", async () => {
    const { ids } = await account({ platform: true, workspaces: 1 });
    const { getVoiceConfig } = await import("@/modules/settings/application/settings.service");
    const cfg = await getVoiceConfig(ids[0]);
    expect(cfg.elevenLabsApiKey).toBe("platform-eleven-key");
    expect(cfg.elevenLabsAgentId).toBe("agent_platform");
    expect(cfg.plivoAuthId).toBe("MAPLATFORM");
    expect(cfg.callerPhone).toBe("+910000000000");
  });

  it("switch On but the account saved only its own agent: NOT paired with the platform key (the DIFMO bug)", async () => {
    const { ids } = await account({ platform: true, workspaces: 1 });
    await put(ids[0], { elevenLabsAgentId: "agent_own" });
    const { getVoiceConfig } = await import("@/modules/settings/application/settings.service");
    const cfg = await getVoiceConfig(ids[0]);
    expect(cfg.elevenLabsAgentId).toBe("agent_own");
    expect(cfg.elevenLabsApiKey).toBe("");
  });

  it("own Plivo account: never the platform's number", async () => {
    const { ids } = await account({ platform: true, workspaces: 1 });
    await put(ids[0], { plivoAuthId: "MAOWN", plivoAuthToken: "o".repeat(40) });
    const { getVoiceConfig } = await import("@/modules/settings/application/settings.service");
    const cfg = await getVoiceConfig(ids[0]);
    expect(cfg.plivoAuthId).toBe("MAOWN");
    expect(cfg.callerPhone).toBe("");
  });
});

describe("one key setup per account", () => {
  it("saving keys in one workspace updates the others; business data stays per workspace", async () => {
    const { ids } = await account({ shared: true });
    await put(ids[1], { voiceApiKey: "old", elevenLabsAgentId: "agent_old", brandName: "Second brand", plivoInboundAppId: "123", smtpHost: "stale.example" });
    await put(ids[0], { voiceApiKey: "new-key", elevenLabsAgentId: "agent_new", brandName: "First brand", plivoInboundAppId: "999" });
    const { shareAccountSetup } = await import("@/modules/settings/application/account-setup.service");
    await shareAccountSetup(ids[0], ["voiceApiKey", "elevenLabsAgentId"]);
    const second = await get(ids[1]);
    expect(second.voiceApiKey).toBe("new-key");
    expect(second.elevenLabsAgentId).toBe("agent_new");
    expect(second.brandName).toBe("Second brand");     // business data: untouched
    expect(second.plivoInboundAppId).toBe("123");     // tied to one workspace: untouched
    expect(second.smtpHost).toBeUndefined();          // a key the account doesn't have: removed
  });

  it("only business data changed: nothing is copied", async () => {
    const { ids } = await account({ shared: true });
    await put(ids[1], { voiceApiKey: "keep" });
    const { shareAccountSetup } = await import("@/modules/settings/application/account-setup.service");
    await shareAccountSetup(ids[0], ["brandName"]);
    expect((await get(ids[1])).voiceApiKey).toBe("keep");
  });

  it("old accounts keep separate keys until the admin picks one workspace's keys for all", async () => {
    const { orgId, ids } = await account({});
    await put(ids[0], { voiceApiKey: "a" });
    await put(ids[1], { voiceApiKey: "b" });
    const { shareAccountSetup, useSetupForWholeAccount, accountSetupStatus } = await import("@/modules/settings/application/account-setup.service");
    await shareAccountSetup(ids[0], ["voiceApiKey"]);
    expect((await get(ids[1])).voiceApiKey).toBe("b");
    expect(await accountSetupStatus(orgId)).toMatchObject({ shared: false, same: false, differs: ["voiceApiKey"] });

    await useSetupForWholeAccount(ids[1]);
    expect((await get(ids[0])).voiceApiKey).toBe("b");
    expect(await accountSetupStatus(orgId)).toMatchObject({ shared: true, same: true });
  });

  it("a one-workspace account becomes shared on its first save, and a new workspace inherits the keys", async () => {
    const { orgId, ids } = await account({ workspaces: 1 });
    await put(ids[0], { voiceApiKey: "solo", elevenLabsAgentId: "agent_solo" });
    const { shareAccountSetup, inheritAccountSetup } = await import("@/modules/settings/application/account-setup.service");
    await shareAccountSetup(ids[0], ["voiceApiKey"]);
    const { Organization } = await import("@/infrastructure/db/models/Organization");
    expect((await Organization.findById(orgId).lean())?.sharedSetup).toBe(true);

    const { Agent } = await import("@/infrastructure/db/models/Agent");
    const fresh = await Agent.create({ name: "New", organizationId: orgId, status: "inactive" });
    await put(String(fresh._id), { whatsappEnabled: "true", brandName: "New" });
    await inheritAccountSetup(String(fresh._id));
    const got = await get(String(fresh._id));
    expect(got.voiceApiKey).toBe("solo");
    expect(got.elevenLabsAgentId).toBe("agent_solo");
    expect(got.brandName).toBe("New");
  });
});

describe("admin switch: same keys for every workspace, or each its own", () => {
  it("switch Off: each workspace keeps a copy and changes only its own keys", async () => {
    const { orgId, ids } = await account({ shared: true });
    await put(ids[0], { voiceApiKey: "acct-key" });
    const { shareAccountSetup } = await import("@/modules/settings/application/account-setup.service");
    await shareAccountSetup(ids[0], ["voiceApiKey"]);
    expect((await get(ids[1])).voiceApiKey).toBe("acct-key");

    const { updateClient } = await import("@/modules/admin/application/admin.service");
    await updateClient(orgId, { sharedSetup: false });
    await put(ids[0], { voiceApiKey: "ws0-only" });
    await shareAccountSetup(ids[0], ["voiceApiKey"]);
    expect((await get(ids[1])).voiceApiKey).toBe("acct-key");

    // A one-workspace account the admin set to Off is not switched back on by itself.
    const { Organization } = await import("@/infrastructure/db/models/Organization");
    expect((await Organization.findById(orgId).lean())!.sharedSetup).toBe(false);
  });

  it("switch On with different keys needs a workspace to copy from; with the same keys it just turns on", async () => {
    const { orgId, ids } = await account({ shared: false });
    await put(ids[0], { voiceApiKey: "a" });
    await put(ids[1], { voiceApiKey: "b" });
    const { updateClient } = await import("@/modules/admin/application/admin.service");
    await expect(updateClient(orgId, { sharedSetup: true })).rejects.toThrow(/different keys/);
    await updateClient(orgId, { useSetupFrom: ids[1] });
    expect((await get(ids[0])).voiceApiKey).toBe("b");

    const other = await account({ shared: false });
    await put(other.ids[0], { voiceApiKey: "same" });
    await put(other.ids[1], { voiceApiKey: "same" });
    await updateClient(other.orgId, { sharedSetup: true });
    const { Organization } = await import("@/infrastructure/db/models/Organization");
    expect((await Organization.findById(other.orgId).lean())!.sharedSetup).toBe(true);
  });
});
