/**
 * Platform unit costs (INR) used by the admin pricing calculator.
 * Tunable defaults — edit in Admin → Pricing; values persist in localStorage.
 */

export interface UnitCosts {
  /** Apify / lead import */
  leadINR: number;
  /** Meta / WhatsApp Cloud or Twilio WA */
  whatsappINR: number;
  /** SMS (Twilio etc.) */
  smsINR: number;
  /** Plivo PSTN + ElevenLabs voice — per call minute */
  callMinuteINR: number;
  /** Assumed average talk+ring minutes per AI call */
  avgCallMinutes: number;
  /** SMTP / Resend per email */
  emailINR: number;
  /** LLM tokens for assistant (per 1k tokens) */
  assistantPer1kINR: number;
}

export const DEFAULT_UNIT_COSTS: UnitCosts = {
  leadINR: 0.8,
  whatsappINR: 0.65,
  smsINR: 1.2,
  callMinuteINR: 12,
  avgCallMinutes: 3,
  emailINR: 0.08,
  assistantPer1kINR: 0.15,
};

export const COSTS_STORAGE_KEY = "salesos.admin.unitCosts.v1";

export function loadUnitCosts(): UnitCosts {
  if (typeof window === "undefined") return { ...DEFAULT_UNIT_COSTS };
  try {
    const raw = localStorage.getItem(COSTS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_UNIT_COSTS };
    const parsed = JSON.parse(raw) as Partial<UnitCosts>;
    return { ...DEFAULT_UNIT_COSTS, ...parsed };
  } catch {
    return { ...DEFAULT_UNIT_COSTS };
  }
}

export function saveUnitCosts(costs: UnitCosts) {
  if (typeof window === "undefined") return;
  localStorage.setItem(COSTS_STORAGE_KEY, JSON.stringify(costs));
}

export interface UsageSnapshot {
  leads: number;
  whatsapp: number;
  sms: number;
  calls: number;
  emails: number;
  assistantTokens: number;
}

export function estimateCogs(usage: UsageSnapshot, costs: UnitCosts): {
  leads: number;
  whatsapp: number;
  sms: number;
  calls: number;
  emails: number;
  assistant: number;
  total: number;
} {
  const leads = usage.leads * costs.leadINR;
  const whatsapp = usage.whatsapp * costs.whatsappINR;
  const sms = usage.sms * costs.smsINR;
  const calls = usage.calls * costs.avgCallMinutes * costs.callMinuteINR;
  const emails = usage.emails * costs.emailINR;
  const assistant = (usage.assistantTokens / 1000) * costs.assistantPer1kINR;
  const total = leads + whatsapp + sms + calls + emails + assistant;
  return { leads, whatsapp, sms, calls, emails, assistant, total };
}

/** Suggested retail = COGS × (1 + markup%/100). */
export function suggestedPrice(cogs: number, markupPct: number): number {
  return cogs * (1 + Math.max(0, markupPct) / 100);
}
