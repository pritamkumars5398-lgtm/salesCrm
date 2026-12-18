import { Agent } from "@/infrastructure/db/models/Agent";
import { Usage } from "@/infrastructure/db/models/Usage";
import { currentMonth } from "@/shared/lib/utils/date";
import { getOrganizationLimits, getOrganizationUsage } from "@/modules/workspaces/application/workspace.service";
import { consumeCredits, getOrgCreditSnapshot } from "@/shared/lib/usage-check";
import { creditsForWithRates, getPricingConfig } from "@/modules/billing/application/pricing-config.service";

/**
 * The AI Assistant's token allowance, backed by the organization's shared credit wallet.
 * Users can keep using the assistant across all models until their shared credits run out.
 */
export interface AssistantAllowance {
  used: number;
  /** -1 = shared credit pool (no fixed token cap), 0 = switched off by admin */
  limit: number;
  /** remaining shared credits */
  credits: number;
  /** estimated tokens usable with remaining credits (Infinity when rate is 0) */
  left: number;
}

async function orgOf(agentId: string): Promise<string | null> {
  const a = await Agent.findById(agentId).select("organizationId").lean();
  return a?.organizationId ? String(a.organizationId) : null;
}

export async function getAssistantAllowance(agentId: string): Promise<AssistantAllowance> {
  const orgId = await orgOf(agentId);
  if (!orgId) return { used: 0, limit: -1, credits: 0, left: Infinity };
  const [{ limits }, usage, snap, pricing] = await Promise.all([
    getOrganizationLimits(orgId),
    getOrganizationUsage(orgId),
    getOrgCreditSnapshot(orgId),
    getPricingConfig(),
  ]);
  const used = usage.assistantTokens ?? 0;
  if (limits.assistantTokensPerMonth === 0) {
    return { used, limit: 0, credits: snap.available, left: 0 };
  }
  const rate = pricing.creditRates.assistant1k;
  const left = rate <= 0 ? Infinity : Math.floor(snap.available / rate) * 1000;
  return { used, limit: -1, credits: snap.available, left };
}

/** Count tokens a chat turn used and deduct the corresponding credits from the shared wallet. */
export async function recordAssistantTokens(agentId: string, tokens: number): Promise<void> {
  if (!Number.isFinite(tokens) || tokens <= 0) return;
  const rounded = Math.round(tokens);
  await Usage.updateOne(
    { agentId, month: currentMonth() },
    { $inc: { assistantTokens: rounded } },
    { upsert: true },
  );
  const pricing = await getPricingConfig();
  const need = creditsForWithRates("assistantTokens", rounded, pricing.creditRates);
  if (need > 0) {
    await consumeCredits(agentId, need);
  }
}

/** For the chat panel: "x tokens left" (null left = unlimited). */
export function allowanceForClient(a: AssistantAllowance) {
  return { used: a.used, limit: a.limit, credits: a.credits, left: Number.isFinite(a.left) ? a.left : null };
}
