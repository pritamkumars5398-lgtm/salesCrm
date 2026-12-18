import { Types } from "mongoose";
import { accountSetupStatus, useSetupForWholeAccount } from "@/modules/settings/application/account-setup.service";
import { Organization } from "@/infrastructure/db/models/Organization";
import { Agent } from "@/infrastructure/db/models/Agent";
import { User } from "@/infrastructure/db/models/User";
import { Membership } from "@/infrastructure/db/models/Membership";
import { Payment } from "@/infrastructure/db/models/Payment";
import { Setting } from "@/infrastructure/db/models/Setting";
import { Usage } from "@/infrastructure/db/models/Usage";
import { PLANS, type PlanId, type PlanLimits } from "@/shared/lib/plans";
import { currentMonth } from "@/shared/lib/utils/date";
import { emptyCredits, FEATURE_LABEL, TOPUP_FIELDS, type TopUpField, type TopUpCredits } from "@/shared/lib/topups";
import { getOrganizationLimits, getOrganizationUsage } from "@/modules/workspaces/application/workspace.service";
import { getOrgCreditSnapshot, getOrgCycleUsage, resetOrgSubscriptionCycle } from "@/shared/lib/usage-check";
import { clearPlatformCredentialCache } from "@/modules/settings/application/platform-credentials";
import { fromSubunits } from "@/modules/billing/application/billing.service";

/**
 * Data for the superadmin panel: every client organization, its subscription,
 * usage, setup and permissions. Real data only.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
export const EXPIRING_DAYS = 5;

export type ClientStatus = "active" | "expiring" | "expired" | "free";

/** Feature switches map onto the plan limits: a limit of 0 = switched off for this client. */
export const FEATURE_LIMIT: Record<Exclude<TopUpField, "credits">, keyof PlanLimits> = {
  callsMade: "callsPerMonth",
  messagesSent: "messagesPerMonth",
  smsSent: "smsPerMonth",
  emailsSent: "emailsPerMonth",
  leadsScraped: "leadsPerMonth",
  assistantTokens: "assistantTokensPerMonth",
};

/** Which channels a workspace has keys for (no network calls - just what's saved). */
const CHANNEL_KEYS: Record<string, string[]> = {
  ai: ["llmApiKey"],
  calls: ["plivoAuthToken", "callApiKey"],
  voice: ["voiceApiKey", "geminiApiKey"],
  whatsapp: ["waApiKey"],
  email: ["smtpPass", "emailApiKey"],
  sms: ["smsApiKey"],
  leads: ["apifyToken", "openaiApiKey", "anthropicApiKey"],
};
export const CHANNEL_NAMES = Object.keys(CHANNEL_KEYS);

function statusOf(plan: { purchasedPlan: PlanId; expiresAt: Date | null; expired: boolean }): ClientStatus {
  if (plan.purchasedPlan === "free") return "free";
  if (plan.expired) return "expired";
  if (plan.expiresAt && plan.expiresAt.getTime() - Date.now() < EXPIRING_DAYS * DAY_MS) return "expiring";
  return "active";
}

function startOfMonth(d = new Date()) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

async function setupByWorkspace(agentIds: Types.ObjectId[]) {
  const keys = Object.values(CHANNEL_KEYS).flat();
  const rows = await Setting.find({ agentId: { $in: agentIds }, key: { $in: keys }, value: { $nin: ["", null] } }).select("agentId key").lean();
  const have = new Map<string, Set<string>>();
  rows.forEach((r) => {
    const id = String(r.agentId);
    if (!have.has(id)) have.set(id, new Set());
    have.get(id)!.add(r.key);
  });
  return (agentId: string) => {
    const set = have.get(agentId) ?? new Set<string>();
    return Object.fromEntries(CHANNEL_NAMES.map((c) => [c, CHANNEL_KEYS[c].some((k) => set.has(k))])) as Record<string, boolean>;
  };
}

export async function listClients() {
  const [orgs, agents, members] = await Promise.all([
    Organization.find().sort({ createdAt: -1 }).lean(),
    Agent.find({ deletedAt: null, organizationId: { $ne: null } }).select("name organizationId status leadCount updatedAt").lean(),
    Membership.aggregate<{ _id: Types.ObjectId; n: number }>([{ $group: { _id: "$organizationId", n: { $sum: 1 } } }]),
  ]);
  const owners = await User.find({ _id: { $in: orgs.map((o) => o.ownerUserId) } }).select("name email").lean();
  const ownerById = new Map(owners.map((u) => [String(u._id), u]));
  const memberCount = new Map(members.map((m) => [String(m._id), m.n]));
  const setup = await setupByWorkspace(agents.map((a) => a._id));

  return Promise.all(orgs.map(async (org) => {
    const orgId = String(org._id);
    const [plan, usage, wallet] = await Promise.all([getOrganizationLimits(orgId), getOrgCycleUsage(orgId), getOrgCreditSnapshot(orgId)]);
    const ws = agents.filter((a) => String(a.organizationId) === orgId);
    const channelsReady = CHANNEL_NAMES.filter((c) => ws.some((w) => setup(String(w._id))[c]));
    const owner = ownerById.get(String(org.ownerUserId));
    return {
      id: orgId,
      name: org.name,
      owner: { name: owner?.name ?? "", email: owner?.email ?? "" },
      createdAt: org.createdAt,
      plan: plan.planId,
      purchasedPlan: plan.purchasedPlan,
      expiresAt: plan.expiresAt,
      status: statusOf(plan),
      limits: plan.limits,
      usage,
      wallet,
      credits: { ...emptyCredits(), ...(org.topUpCredits ?? {}) } as TopUpCredits,
      workspaces: ws.map((w) => ({ id: String(w._id), name: w.name, live: w.status === "active", leads: w.leadCount ?? 0 })),
      members: memberCount.get(orgId) ?? 0,
      channelsReady,
      usesPlatformCredentials: !!org.usesPlatformCredentials,
      lastActive: ws.reduce<Date | null>((m, w) => (!m || (w.updatedAt && w.updatedAt > m) ? w.updatedAt ?? m : m), null),
    };
  }));
}

export async function platformOverview() {
  const clients = await listClients();
  const monthStart = startOfMonth();
  const [paidThisMonth, paidAll] = await Promise.all([
    Payment.find({ status: "paid", updatedAt: { $gte: monthStart } }).select("amount kind").lean(),
    Payment.aggregate<{ total: number }>([{ $match: { status: "paid" } }, { $group: { _id: null, total: { $sum: "$amount" } } }]),
  ]);
  const usageFields = TOPUP_FIELDS.filter((f): f is Exclude<TopUpField, "credits"> => f !== "credits");
  const usage = Object.fromEntries(
    usageFields.map((f) => [f, clients.reduce((s, c) => s + (c.usage[f] ?? 0), 0)]),
  ) as Record<Exclude<TopUpField, "credits">, number>;
  const count = (s: ClientStatus) => clients.filter((c) => c.status === s).length;
  return {
    month: currentMonth(),
    clients: { total: clients.length, active: count("active"), expiring: count("expiring"), expired: count("expired"), free: count("free") },
    revenue: {
      thisMonth: paidThisMonth.reduce((s, p) => s + p.amount, 0) / 100,
      thisMonthPlans: paidThisMonth.filter((p) => p.kind !== "topup").reduce((s, p) => s + p.amount, 0) / 100,
      thisMonthTopUps: paidThisMonth.filter((p) => p.kind === "topup").reduce((s, p) => s + p.amount, 0) / 100,
      allTime: (paidAll[0]?.total ?? 0) / 100,
    },
    usage,
    workspaces: clients.reduce((s, c) => s + c.workspaces.length, 0),
    /** clients that need a look: expiring/expired, near a limit, or nothing set up */
    attention: clients
      .map((c) => {
        const reasons: string[] = [];
        if (c.status === "expiring") reasons.push("Plan ends soon");
        if (c.status === "expired") reasons.push("Plan expired");
        const w = (c as { wallet?: { available: number; monthlyGrant: number } }).wallet;
        if (w && w.available <= 0) reasons.push("0 CRD left");
        else if (w && w.monthlyGrant > 0 && w.available <= w.monthlyGrant * 0.15) {
          reasons.push(`Low credits (${w.available.toLocaleString("en-IN")} CRD left)`);
        }
        if (c.workspaces.length && c.channelsReady.length === 0) reasons.push("Nothing set up yet");
        return { id: c.id, name: c.name, email: c.owner.email, reasons };
      })
      .filter((a) => a.reasons.length)
      .slice(0, 12),
    recentClients: clients.slice(0, 6).map((c) => ({ id: c.id, name: c.name, email: c.owner.email, createdAt: c.createdAt, plan: c.purchasedPlan, status: c.status })),
  };
}

export async function getClient(orgId: string) {
  if (!Types.ObjectId.isValid(orgId)) return null;
  const org = await Organization.findById(orgId).lean();
  if (!org) return null;
  const all = await listClients();
  const base = all.find((c) => c.id === orgId)!;
  const agentIds = (await Agent.find({ organizationId: orgId }).select("_id").lean()).map((a) => a._id);
  const [memberships, payments, history] = await Promise.all([
    Membership.find({ organizationId: orgId }).lean(),
    Payment.find({ organizationId: orgId, status: { $ne: "created" } }).sort({ createdAt: -1 }).limit(50).lean(),
    Usage.aggregate<{ _id: string } & Record<TopUpField, number>>([
      { $match: { agentId: { $in: agentIds } } },
      { $group: { _id: "$month", ...Object.fromEntries(TOPUP_FIELDS.map((f) => [f, { $sum: `$${f}` }])) } },
      { $sort: { _id: -1 } },
      { $limit: 6 },
    ]),
  ]);
  const users = await User.find({ _id: { $in: memberships.map((m) => m.userId) } }).select("name email").lean();
  const userById = new Map(users.map((u) => [String(u._id), u]));
  const setup = await setupByWorkspace(agentIds);
  let customLimits: Partial<PlanLimits> = {};
  try { customLimits = org.customLimits ? JSON.parse(org.customLimits) : {}; } catch { /* ignore */ }

  return {
    ...base,
    customLimits,
    planLimits: PLANS[base.plan].limits,
    team: memberships.map((m) => ({
      name: userById.get(String(m.userId))?.name ?? "",
      email: userById.get(String(m.userId))?.email ?? "",
      role: m.role,
      allWorkspaces: m.allWorkspaces,
    })),
    workspaces: base.workspaces.map((w) => ({ ...w, setup: setup(w.id) })),
    keySetup: await accountSetupStatus(orgId),
    payments: payments.map((p) => {
      const currency = p.currency ?? "INR";
      return {
        id: String(p._id), kind: p.kind ?? "plan", planId: p.planId, topUpField: p.topUpField, topUpUnits: p.topUpUnits,
        amount: fromSubunits(p.amount, currency), currency, status: p.status, createdAt: p.createdAt, periodEnd: p.periodEnd,
      };
    }),
    history: history.map((h) => ({ month: h._id, ...Object.fromEntries(TOPUP_FIELDS.map((f) => [f, h[f] ?? 0])) })),
  };
}

export interface ClientUpdate {
  plan?: PlanId;
  /** ISO date, or null for no expiry */
  planExpiresAt?: string | null;
  /** per-feature monthly limit override: number (-1 unlimited, 0 off) or null to use the plan's */
  limits?: Partial<Record<keyof PlanLimits, number | null>>;
  usesPlatformCredentials?: boolean;
  /** Use this workspace's keys for every workspace of the account (one setup). */
  useSetupFrom?: string;
  /** true = one key setup for every workspace; false = each workspace sets its own keys. */
  sharedSetup?: boolean;
  /** free credits to add (or remove with a negative number) */
  grantCredits?: Partial<Record<TopUpField, number>>;
  name?: string;
}

export async function updateClient(orgId: string, u: ClientUpdate) {
  const org = await Organization.findById(orgId);
  if (!org) throw new Error("Client not found.");
  if (u.name !== undefined) {
    const n = String(u.name).replace(/\s+/g, " ").trim().slice(0, 80);
    if (n) org.name = n;
  }
  let planChangedByAdmin = false;
  if (u.plan !== undefined) {
    if (!PLANS[u.plan]) throw new Error("Unknown plan.");
    planChangedByAdmin = org.plan !== u.plan;
    org.plan = u.plan;
  }
  if (u.planExpiresAt !== undefined) {
    const d = u.planExpiresAt ? new Date(u.planExpiresAt) : null;
    if (d && Number.isNaN(d.getTime())) throw new Error("Invalid expiry date.");
    org.planExpiresAt = d;
  }
  if (u.limits) {
    let custom: Record<string, number> = {};
    try { custom = org.customLimits ? JSON.parse(org.customLimits) : {}; } catch { custom = {}; }
    for (const [k, v] of Object.entries(u.limits)) {
      if (v === null || v === undefined) delete custom[k];
      else if (Number.isInteger(v) && v >= -1 && v <= 10_000_000) custom[k] = v;
      else throw new Error(`Invalid limit for ${k}.`);
    }
    org.customLimits = Object.keys(custom).length ? JSON.stringify(custom) : "";
  }
  if (u.usesPlatformCredentials !== undefined) {
    org.usesPlatformCredentials = !!u.usesPlatformCredentials;
    clearPlatformCredentialCache();
  }
  if (u.useSetupFrom !== undefined) {
    const from = await Agent.findOne({ _id: Types.ObjectId.isValid(u.useSetupFrom) ? u.useSetupFrom : null, organizationId: org._id, deletedAt: null }).select("_id").lean();
    if (!from) throw new Error("That workspace isn't in this account.");
    await useSetupForWholeAccount(String(from._id));
    org.sharedSetup = true;
  } else if (u.sharedSetup === true && !org.sharedSetup) {
    // Turning it on only works as-is when every workspace already has the same keys.
    const status = await accountSetupStatus(String(org._id));
    if (!status.same) throw new Error("The workspaces have different keys - pick which workspace's keys to use for all.");
    org.sharedSetup = true;
  } else if (u.sharedSetup === false) {
    // Each workspace keeps a copy of today's keys and can change them on its own.
    org.sharedSetup = false;
  }
  await org.save();
  if (planChangedByAdmin) {
    await resetOrgSubscriptionCycle(orgId);
  }
  if (u.grantCredits) {
    const inc: Record<string, number> = {};
    for (const [f, n] of Object.entries(u.grantCredits)) {
      if (!TOPUP_FIELDS.includes(f as TopUpField) || !Number.isInteger(n) || n === 0 || Math.abs(n!) > 1_000_000) continue;
      inc[`topUpCredits.${f}`] = n!;
    }
    if (Object.keys(inc).length) {
      await Organization.updateOne({ _id: orgId }, { $inc: inc });
      // never below zero
      await Organization.updateOne({ _id: orgId }, [{ $set: Object.fromEntries(TOPUP_FIELDS.map((f) => [`topUpCredits.${f}`, { $max: [0, { $ifNull: [`$topUpCredits.${f}`, 0] }] }])) }]);
    }
  }
  return getClient(orgId);
}

export async function listPayments() {
  const payments = await Payment.find({ status: { $ne: "created" } }).sort({ createdAt: -1 }).limit(300).lean();
  const orgs = await Organization.find({ _id: { $in: payments.map((p) => p.organizationId) } }).select("name").lean();
  const orgName = new Map(orgs.map((o) => [String(o._id), o.name]));
  return payments.map((p) => {
    const currency = p.currency ?? "INR";
    return {
      id: String(p._id), clientId: String(p.organizationId), client: orgName.get(String(p.organizationId)) ?? "-",
      kind: p.kind ?? "plan", planId: p.planId, topUpField: p.topUpField, topUpUnits: p.topUpUnits,
      amount: fromSubunits(p.amount, currency), currency, status: p.status, createdAt: p.createdAt, periodEnd: p.periodEnd,
      fake: String(p.razorpayOrderId).startsWith("fake_"), failureReason: p.failureReason,
    };
  });
}

/**
 * Every organization's current subscription for the admin Subscriptions page:
 * plan, status, expiry, list price, and latest paid plan payment.
 */
export async function listSubscriptions() {
  const clients = await listClients();
  const orgIds = clients.map((c) => new Types.ObjectId(c.id));
  const paidPlans = await Payment.find({
    organizationId: { $in: orgIds },
    status: "paid",
    kind: { $ne: "topup" },
  })
    .sort({ createdAt: -1 })
    .select("organizationId planId amount createdAt periodEnd razorpayOrderId")
    .lean();

  const lastByOrg = new Map<string, (typeof paidPlans)[number]>();
  const paidCountByOrg = new Map<string, number>();
  const paidTotalByOrg = new Map<string, number>();
  for (const p of paidPlans) {
    const id = String(p.organizationId);
    paidCountByOrg.set(id, (paidCountByOrg.get(id) ?? 0) + 1);
    paidTotalByOrg.set(id, (paidTotalByOrg.get(id) ?? 0) + (p.amount ?? 0));
    if (!lastByOrg.has(id)) lastByOrg.set(id, p);
  }

  const subscriptions = clients.map((c) => {
    const last = lastByOrg.get(c.id);
    const catalog = PLANS[c.purchasedPlan] ?? PLANS.free;
    const daysLeft =
      c.expiresAt && c.status !== "expired" && c.purchasedPlan !== "free"
        ? Math.max(0, Math.ceil((new Date(c.expiresAt).getTime() - Date.now()) / DAY_MS))
        : null;
    return {
      id: c.id,
      client: c.name,
      owner: c.owner,
      plan: c.plan,
      purchasedPlan: c.purchasedPlan,
      status: c.status,
      expiresAt: c.expiresAt,
      daysLeft,
      priceINR: catalog.priceINR,
      workspaces: c.workspaces.length,
      members: c.members,
      createdAt: c.createdAt,
      payments: paidCountByOrg.get(c.id) ?? 0,
      revenueINR: Math.round((paidTotalByOrg.get(c.id) ?? 0) / 100),
      lastPayment: last
        ? {
            planId: last.planId ?? c.purchasedPlan,
            amountINR: (last.amount ?? 0) / 100,
            paidAt: last.createdAt,
            periodEnd: last.periodEnd ?? null,
            fake: String(last.razorpayOrderId || "").startsWith("fake_"),
          }
        : null,
    };
  });

  // Active / ending first, then expired, then free; within each group newest first.
  const rank: Record<ClientStatus, number> = { active: 0, expiring: 1, expired: 2, free: 3 };
  subscriptions.sort((a, b) => {
    const d = rank[a.status] - rank[b.status];
    if (d !== 0) return d;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  const count = (s: ClientStatus) => subscriptions.filter((x) => x.status === s).length;
  return {
    summary: {
      total: subscriptions.length,
      active: count("active"),
      expiring: count("expiring"),
      expired: count("expired"),
      free: count("free"),
      mrrINR: subscriptions
        .filter((s) => s.status === "active" || s.status === "expiring")
        .reduce((sum, s) => sum + (s.priceINR || 0), 0),
    },
    subscriptions,
  };
}
