export type PlanId = "free" | "starter" | "growth" | "pro";

export interface PlanLimits {
  leadsPerMonth: number;    // -1 = unlimited (legacy display; gating is credits)
  messagesPerMonth: number;
  callsPerMonth: number;
  emailsPerMonth: number;
  smsPerMonth: number;
  /** AI Assistant (chat panel) tokens per month; -1 = unlimited */
  assistantTokensPerMonth: number;
  /** business lines (workspaces) one organization may run */
  workspaces: number;
}

export interface Plan {
  id: PlanId;
  name: string;
  priceINR: number;
  color: string;
  badge?: string;
  /** Monthly credit grant (shared wallet). Resets each billing month. */
  creditsPerMonth: number;
  limits: PlanLimits;
  features: string[];
}

/**
 * Credit pools sized from CREDIT_RATES (call=20/min @3min avg, WA=1, email=1, lead=2, …)
 * so a typical mix fits under the subscription price with ~healthy margin.
 */
export const PLANS: Record<PlanId, Plan> = {
  free: {
    id: "free",
    name: "Free",
    priceINR: 0,
    color: "#64748b",
    creditsPerMonth: 500,
    limits: {
      leadsPerMonth: 25,
      messagesPerMonth: 50,
      callsPerMonth: 5,
      emailsPerMonth: 100,
      smsPerMonth: 20,
      workspaces: 2,
      assistantTokensPerMonth: 50000,
    },
    features: [
      "500 credits / month",
      "AI calls: 20 credits / minute",
      "WhatsApp: 1 credit / message",
      "Email: 1 credit / email",
      "2 business workspaces",
      "Platform setup included (no API keys needed)",
    ],
  },
  starter: {
    id: "starter",
    name: "Starter",
    priceINR: 999,
    color: "#df2a2a",
    creditsPerMonth: 4000,
    limits: {
      leadsPerMonth: 200,
      messagesPerMonth: 500,
      callsPerMonth: 30,
      emailsPerMonth: -1,
      smsPerMonth: 200,
      workspaces: 3,
      assistantTokensPerMonth: 300000,
    },
    features: [
      "4,000 credits / month",
      "~66 AI call minutes (or mix with WhatsApp/email)",
      "3 business workspaces",
      "CRM pipeline + email sequences",
      "Buy extra credit packs anytime",
    ],
  },
  growth: {
    id: "growth",
    name: "Growth",
    priceINR: 2499,
    color: "#8b5cf6",
    badge: "Most Popular",
    creditsPerMonth: 12000,
    limits: {
      leadsPerMonth: 1000,
      messagesPerMonth: 2000,
      callsPerMonth: 100,
      emailsPerMonth: -1,
      smsPerMonth: 1000,
      workspaces: 5,
      assistantTokensPerMonth: 1000000,
    },
    features: [
      "12,000 credits / month",
      "~200 AI call minutes (or mix freely)",
      "5 business workspaces",
      "Priority support",
      "CSV export",
    ],
  },
  pro: {
    id: "pro",
    name: "Pro",
    priceINR: 4999,
    color: "#f59e0b",
    creditsPerMonth: 50000,
    limits: {
      leadsPerMonth: 5000,
      messagesPerMonth: -1,
      callsPerMonth: 500,
      emailsPerMonth: -1,
      smsPerMonth: 3000,
      workspaces: -1,
      assistantTokensPerMonth: -1,
    },
    features: [
      "50,000 credits / month",
      "Unlimited workspaces",
      "API access + webhooks",
      "White-label option",
      "Highest monthly credit pool",
    ],
  },
};

export function getPlanLimit(plan: PlanId, key: keyof PlanLimits): number {
  return PLANS[plan].limits[key];
}

export function isUnlimited(plan: PlanId, key: keyof PlanLimits): boolean {
  return PLANS[plan].limits[key] === -1;
}

export function usagePercent(used: number, plan: PlanId, key: keyof PlanLimits): number {
  const limit = PLANS[plan].limits[key];
  if (limit === -1) return 0;
  return Math.min(100, Math.round((used / limit) * 100));
}

export function planCredits(plan: PlanId): number {
  return PLANS[plan]?.creditsPerMonth ?? PLANS.free.creditsPerMonth;
}
