import { Usage } from "@/infrastructure/db/models/Usage";
import { Setting } from "@/infrastructure/db/models/Setting";
import { Agent } from "@/infrastructure/db/models/Agent";
import { Organization } from "@/infrastructure/db/models/Organization";
import { PLANS, planCredits, type PlanId } from "@/shared/lib/plans";
import { currentMonth } from "@/shared/lib/utils/date";
import { creditsFor, type UsageCreditField } from "@/shared/lib/credits";
import { creditsForWithRates, getPricingConfig } from "@/modules/billing/application/pricing-config.service";
import { getOrganizationLimits, getOrganizationUsage, UsageField } from "@/modules/workspaces/application/workspace.service";

/**
 * Credit-first gating. Feature counters remain for analytics; spend comes from:
 *  1) monthly plan credits (Usage.creditsUsed vs plan.creditsPerMonth)
 *  2) purchased unified credits (topUpCredits.credits)
 *  3) legacy per-feature top-ups (only when the matching field is requested)
 */

export async function getOrgCreditSnapshot(organizationId: string): Promise<{
  planId: PlanId;
  monthlyGrant: number;
  monthlyUsed: number;
  monthlyLeft: number;
  purchasedCredits: number;
  available: number;
}> {
  const [{ planId }, usage, org, pricing] = await Promise.all([
    getOrganizationLimits(organizationId),
    getOrganizationUsage(organizationId),
    Organization.findById(organizationId).select("topUpCredits").lean(),
    getPricingConfig(),
  ]);
  const monthlyGrant = pricing.plans[planId]?.creditsPerMonth ?? planCredits(planId);
  const monthlyUsed = usage.creditsUsed ?? 0;
  const monthlyLeft = Math.max(0, monthlyGrant - monthlyUsed);
  const purchasedCredits = Math.max(0, org?.topUpCredits?.credits ?? 0);
  return {
    planId,
    monthlyGrant,
    monthlyUsed,
    monthlyLeft,
    purchasedCredits,
    available: monthlyLeft + purchasedCredits,
  };
}

/**
 * Atomically consume `need` credits from monthly grant first, then purchased wallet.
 * Also increments Usage.creditsUsed on the given workspace for the monthly portion.
 */
export async function consumeCredits(agentId: string, need: number): Promise<boolean> {
  if (need <= 0) return true;
  const agent = await Agent.findById(agentId).select("organizationId").lean();
  if (!agent?.organizationId) {
    // Legacy workspace without org: allow (no wallet).
    return true;
  }
  const orgId = String(agent.organizationId);
  const snap = await getOrgCreditSnapshot(orgId);
  if (snap.available < need) return false;

  const fromMonthly = Math.min(snap.monthlyLeft, need);
  const fromPurchased = need - fromMonthly;

  if (fromPurchased > 0) {
    const paid = await Organization.findOneAndUpdate(
      { _id: orgId, "topUpCredits.credits": { $gte: fromPurchased } },
      { $inc: { "topUpCredits.credits": -fromPurchased } },
      { new: true },
    ).select("_id").lean();
    if (!paid) return false;
  }

  if (fromMonthly > 0) {
    await Usage.findOneAndUpdate(
      { agentId, month: currentMonth() },
      { $inc: { creditsUsed: fromMonthly } },
      { upsert: true },
    );
  }
  return true;
}

/**
 * True when the org can afford `amount` units of this usage field.
 * For callsMade, `amount` is **minutes** (not call count).
 * Does not spend — call `consumeCredits` / use checkUsageLimit which spends.
 */
export async function hasCreditsFor(
  agentId: string,
  field: UsageCreditField,
  amount: number = 1,
): Promise<boolean> {
  const pricing = await getPricingConfig();
  const need = creditsForWithRates(field, amount, pricing.creditRates);
  if (need <= 0) return true;
  const agent = await Agent.findById(agentId).select("organizationId").lean();
  if (!agent?.organizationId) return true;
  const snap = await getOrgCreditSnapshot(String(agent.organizationId));
  if (snap.available >= need) return true;

  // Legacy per-feature top-up fallback (old packs).
  const org = await Organization.findById(agent.organizationId).select("topUpCredits").lean();
  const legacy = (org?.topUpCredits as Record<string, number> | undefined)?.[field] ?? 0;
  return legacy >= amount;
}

/**
 * Spend credits for this action (atomic). Returns false if the wallet is empty.
 * For callsMade, pass **minutes**. Falls back to legacy per-feature top-ups.
 */
export async function checkUsageLimit(
  agentId: string,
  field: UsageField,
  incrementAmount: number = 1,
): Promise<boolean> {
  const pricing = await getPricingConfig();
  const need = creditsForWithRates(field, incrementAmount, pricing.creditRates);
  if (need <= 0) return true;

  const agent = await Agent.findById(agentId).select("organizationId").lean();

  if (agent?.organizationId) {
    const orgId = String(agent.organizationId);
    // Feature switched off by admin (limit 0).
    const { limits } = await getOrganizationLimits(orgId);
    const LIMIT_KEY: Record<UsageField, keyof typeof limits> = {
      leadsScraped: "leadsPerMonth",
      messagesSent: "messagesPerMonth",
      emailsSent: "emailsPerMonth",
      smsSent: "smsPerMonth",
      callsMade: "callsPerMonth",
      assistantTokens: "assistantTokensPerMonth",
    };
    if (limits[LIMIT_KEY[field]] === 0) return false;

    if (await consumeCredits(agentId, need)) return true;

    // Legacy: spend per-feature top-up units (pre-credit packs).
    const paid = await Organization.findOneAndUpdate(
      { _id: orgId, [`topUpCredits.${field}`]: { $gte: incrementAmount } },
      { $inc: { [`topUpCredits.${field}`]: -incrementAmount } },
      { new: true },
    ).select("_id").lean();
    return !!paid;
  }

  // Workspaces not on an org — keep old plan Settings behavior.
  const month = currentMonth();
  const [usage, planRow, customLimitsRow] = await Promise.all([
    Usage.findOne({ agentId, month }).lean(),
    Setting.findOne({ agentId, key: "plan" }).lean(),
    Setting.findOne({ agentId, key: "custom_limits" }).lean(),
  ]);

  const planId = (planRow?.value ?? "free") as PlanId;
  let grant = planCredits(planId);
  if (customLimitsRow?.value) {
    try {
      const custom = JSON.parse(customLimitsRow.value);
      if (typeof custom.creditsPerMonth === "number") grant = custom.creditsPerMonth;
    } catch (e) {
      console.error("Failed to parse custom limits", e);
    }
  }
  const used = usage?.creditsUsed ?? 0;
  if (used + need <= grant) {
    await Usage.findOneAndUpdate({ agentId, month }, { $inc: { creditsUsed: need } }, { upsert: true });
    return true;
  }
  return false;
}

export { creditsFor };
