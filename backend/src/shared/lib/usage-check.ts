import { Usage } from "@/infrastructure/db/models/Usage";
import { Setting } from "@/infrastructure/db/models/Setting";
import { Agent } from "@/infrastructure/db/models/Agent";
import { Organization } from "@/infrastructure/db/models/Organization";
import { PLANS, planCredits, type PlanId } from "@/shared/lib/plans";
import { currentMonth } from "@/shared/lib/utils/date";
import { creditsFor, type UsageCreditField } from "@/shared/lib/credits";
import { creditsForWithRates, getPricingConfig, type PricingConfig } from "@/modules/billing/application/pricing-config.service";
import { getOrganizationLimits, getOrganizationUsage, UsageField, type OrgUsage } from "@/modules/workspaces/application/workspace.service";

export type ServiceBreakdown = {
  calls: number;
  whatsapp: number;
  leads: number;
  email: number;
  sms: number;
  assistant: number;
};

function reconcileBreakdown(
  totalUsed: number,
  lockedRaw: Partial<ServiceBreakdown> | undefined,
  usage: { callMinutes?: number; messagesSent?: number; leadsScraped?: number; emailsSent?: number; smsSent?: number; assistantTokens?: number },
  rates: PricingConfig["creditRates"],
): ServiceBreakdown {
  const locked: ServiceBreakdown = {
    calls: lockedRaw?.calls ?? 0,
    whatsapp: lockedRaw?.whatsapp ?? 0,
    leads: lockedRaw?.leads ?? 0,
    email: lockedRaw?.email ?? 0,
    sms: lockedRaw?.sms ?? 0,
    assistant: lockedRaw?.assistant ?? 0,
  };
  const lockedSum = locked.calls + locked.whatsapp + locked.leads + locked.email + locked.sms + locked.assistant;
  const untracked = Math.max(0, totalUsed - lockedSum);
  if (untracked <= 0) return locked;

  const weights: ServiceBreakdown = {
    calls: creditsForWithRates("callsMade", usage.callMinutes ?? 0, rates),
    whatsapp: creditsForWithRates("messagesSent", usage.messagesSent ?? 0, rates),
    leads: creditsForWithRates("leadsScraped", usage.leadsScraped ?? 0, rates),
    email: creditsForWithRates("emailsSent", usage.emailsSent ?? 0, rates),
    sms: creditsForWithRates("smsSent", usage.smsSent ?? 0, rates),
    assistant: creditsForWithRates("assistantTokens", usage.assistantTokens ?? 0, rates),
  };
  const weightSum = weights.calls + weights.whatsapp + weights.leads + weights.email + weights.sms + weights.assistant;
  const out = { ...locked };
  if (weightSum > 0) {
    const keys = ["calls", "whatsapp", "leads", "email", "sms", "assistant"] as const;
    let distributed = 0;
    let maxKey: (typeof keys)[number] = "calls";
    for (const k of keys) {
      if (weights[k] > weights[maxKey]) maxKey = k;
      const add = Math.floor((weights[k] / weightSum) * untracked);
      out[k] += add;
      distributed += add;
    }
    out[maxKey] += untracked - distributed;
  } else {
    out.calls += untracked;
  }
  return out;
}

/**
 * Lazily seed subscription-cycle credit fields once for existing organizations
 * from the current calendar month's Usage so no active credits are lost.
 */
async function ensureOrgCycleInitialized(organizationId: string) {
  const existing = await Organization.findById(organizationId)
    .select("cycleCreditsUsed cycleCreditsByService cycleStartedAt cycleActivityOffset topUpCredits")
    .lean();
  if (!existing) return null;
  if (typeof existing.cycleCreditsUsed === "number") return existing;

  const [usage, pricing] = await Promise.all([
    getOrganizationUsage(organizationId, currentMonth()),
    getPricingConfig(),
  ]);
  const initialUsed = usage.creditsUsed ?? 0;
  const initialBreakdown = reconcileBreakdown(initialUsed, usage.creditsByService, usage, pricing.creditRates);
  const seeded = await Organization.findOneAndUpdate(
    { _id: organizationId, cycleCreditsUsed: { $exists: false } },
    {
      $set: {
        cycleStartedAt: new Date(),
        cycleCreditsUsed: initialUsed,
        cycleCreditsByService: initialBreakdown,
      },
    },
    { new: true },
  )
    .select("cycleCreditsUsed cycleCreditsByService cycleStartedAt cycleActivityOffset topUpCredits")
    .lean();
  return seeded ?? existing;
}

/**
 * Reset subscription-cycle counters when a plan period ends and is purchased again
 * (or when switching plans). Unused `topUpCredits.credits` stay untouched and carry forward.
 */
export async function resetOrgSubscriptionCycle(organizationId: string): Promise<void> {
  const month = currentMonth();
  const usage = await getOrganizationUsage(organizationId, month);
  await Organization.updateOne(
    { _id: organizationId },
    {
      $set: {
        cycleStartedAt: new Date(),
        cycleCreditsUsed: 0,
        cycleCreditsByService: { calls: 0, whatsapp: 0, leads: 0, email: 0, sms: 0, assistant: 0 },
        cycleActivityOffset: {
          month,
          leadsScraped: usage.leadsScraped,
          messagesSent: usage.messagesSent,
          callsMade: usage.callsMade,
          callMinutes: usage.callMinutes,
          emailsSent: usage.emailsSent,
          smsSent: usage.smsSent,
          assistantTokens: usage.assistantTokens,
        },
      },
    },
  );
}

/**
 * Activity counters across the active subscription cycle (e.g. Dec 14 -> Jan 13),
 * independent of calendar month boundary resets.
 */
export async function getOrgCycleUsage(organizationId: string): Promise<OrgUsage> {
  const org = await ensureOrgCycleInitialized(organizationId);
  const startMonth = org?.cycleActivityOffset?.month
    || (org?.cycleStartedAt ? new Date(org.cycleStartedAt).toISOString().slice(0, 7) : currentMonth());
  const agentIds = (await Agent.find({ organizationId }).select("_id").lean()).map((a) => a._id);
  const [row] = await Usage.aggregate<
    Record<UsageField, number> & { callMinutes: number }
  >([
    { $match: { agentId: { $in: agentIds }, month: { $gte: startMonth } } },
    {
      $group: {
        _id: null,
        leadsScraped: { $sum: "$leadsScraped" },
        messagesSent: { $sum: "$messagesSent" },
        callsMade: { $sum: "$callsMade" },
        callMinutes: { $sum: { $ifNull: ["$callMinutes", 0] } },
        emailsSent: { $sum: "$emailsSent" },
        smsSent: { $sum: "$smsSent" },
        assistantTokens: { $sum: { $ifNull: ["$assistantTokens", 0] } },
      },
    },
  ]);

  const off = org?.cycleActivityOffset;
  const bd: ServiceBreakdown = {
    calls: org?.cycleCreditsByService?.calls ?? 0,
    whatsapp: org?.cycleCreditsByService?.whatsapp ?? 0,
    leads: org?.cycleCreditsByService?.leads ?? 0,
    email: org?.cycleCreditsByService?.email ?? 0,
    sms: org?.cycleCreditsByService?.sms ?? 0,
    assistant: org?.cycleCreditsByService?.assistant ?? 0,
  };

  return {
    leadsScraped: Math.max(0, (row?.leadsScraped ?? 0) - (off?.leadsScraped ?? 0)),
    messagesSent: Math.max(0, (row?.messagesSent ?? 0) - (off?.messagesSent ?? 0)),
    callsMade: Math.max(0, (row?.callsMade ?? 0) - (off?.callsMade ?? 0)),
    callMinutes: Math.max(0, (row?.callMinutes ?? 0) - (off?.callMinutes ?? 0)),
    emailsSent: Math.max(0, (row?.emailsSent ?? 0) - (off?.emailsSent ?? 0)),
    smsSent: Math.max(0, (row?.smsSent ?? 0) - (off?.smsSent ?? 0)),
    assistantTokens: Math.max(0, (row?.assistantTokens ?? 0) - (off?.assistantTokens ?? 0)),
    creditsUsed: org?.cycleCreditsUsed ?? 0,
    creditsByService: bd,
  };
}

/**
 * Subscription-cycle credit gating. Credits belong to the user's purchase cycle
 * (does NOT reset on the 1st of a calendar month):
 *  1) active plan cycle credits (`Organization.cycleCreditsUsed` vs `plan.creditsPerMonth`)
 *  2) purchased unified credits (`Organization.topUpCredits.credits` — never expire; carried forward until spent)
 *  3) legacy per-feature top-ups
 */
export async function getOrgCreditSnapshot(organizationId: string): Promise<{
  planId: PlanId;
  monthlyGrant: number;
  monthlyUsed: number;
  monthlyLeft: number;
  purchasedCredits: number;
  available: number;
  cycleStartedAt?: Date;
  breakdown: ServiceBreakdown;
}> {
  const [{ planId }, org, pricing] = await Promise.all([
    getOrganizationLimits(organizationId),
    ensureOrgCycleInitialized(organizationId),
    getPricingConfig(),
  ]);
  const monthlyGrant = pricing.plans[planId]?.creditsPerMonth ?? planCredits(planId);
  const monthlyUsed = org?.cycleCreditsUsed ?? 0;
  const monthlyLeft = Math.max(0, monthlyGrant - monthlyUsed);
  const purchasedCredits = Math.max(0, org?.topUpCredits?.credits ?? 0);
  const breakdown: ServiceBreakdown = {
    calls: org?.cycleCreditsByService?.calls ?? 0,
    whatsapp: org?.cycleCreditsByService?.whatsapp ?? 0,
    leads: org?.cycleCreditsByService?.leads ?? 0,
    email: org?.cycleCreditsByService?.email ?? 0,
    sms: org?.cycleCreditsByService?.sms ?? 0,
    assistant: org?.cycleCreditsByService?.assistant ?? 0,
  };
  return {
    planId,
    monthlyGrant,
    monthlyUsed,
    monthlyLeft,
    purchasedCredits,
    available: monthlyLeft + purchasedCredits,
    cycleStartedAt: org?.cycleStartedAt,
    breakdown,
  };
}

const SERVICE_KEY_FOR_FIELD: Record<UsageCreditField, "calls" | "whatsapp" | "leads" | "email" | "sms" | "assistant"> = {
  callsMade: "calls",
  messagesSent: "whatsapp",
  leadsScraped: "leads",
  emailsSent: "email",
  smsSent: "sms",
  assistantTokens: "assistant",
};

/**
 * Atomically consume `need` credits from subscription-cycle base plan credits first,
 * then carried/purchased top-up credits. Locks spent credits at action time so future
 * admin rate changes never rewrite history and 1st-of-month never resets active plans.
 */
export async function consumeCredits(
  agentId: string,
  need: number,
  field?: UsageCreditField,
): Promise<boolean> {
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

  const orgFilter: Record<string, unknown> = { _id: orgId };
  const orgInc: Record<string, number> = {};
  if (fromPurchased > 0) {
    orgFilter["topUpCredits.credits"] = { $gte: fromPurchased };
    orgInc["topUpCredits.credits"] = -fromPurchased;
  }
  if (fromMonthly > 0) orgInc.cycleCreditsUsed = fromMonthly;
  if (field) orgInc[`cycleCreditsByService.${SERVICE_KEY_FOR_FIELD[field]}`] = need;

  if (Object.keys(orgInc).length > 0) {
    const updatedOrg = await Organization.findOneAndUpdate(
      orgFilter,
      { $inc: orgInc },
      { new: true },
    ).select("_id").lean();
    if (!updatedOrg) return false;
  }

  const usageInc: Record<string, number> = {};
  if (fromMonthly > 0) usageInc.creditsUsed = fromMonthly;
  if (field) usageInc[`creditsByService.${SERVICE_KEY_FOR_FIELD[field]}`] = need;

  if (Object.keys(usageInc).length > 0) {
    await Usage.findOneAndUpdate(
      { agentId, month: currentMonth() },
      { $inc: usageInc },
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
    if (await consumeCredits(agentId, need, field)) return true;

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
    await Usage.findOneAndUpdate(
      { agentId, month },
      { $inc: { creditsUsed: need, [`creditsByService.${SERVICE_KEY_FOR_FIELD[field]}`]: need } },
      { upsert: true },
    );
    return true;
  }
  return false;
}

export { creditsFor };
