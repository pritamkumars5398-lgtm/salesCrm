/**
 * Platform unit costs (INR) used by the admin pricing calculator.
 * Defaults match public provider list prices (India) + ElevenLabs Agents.
 * Tunable in Admin → Pricing; values persist in localStorage.
 */
import { PROVIDER_COGS_INR, CREDIT_RATES, creditsFor, type UsageCreditField } from "@/lib/credits";

export interface UnitCosts {
  /** Apify / lead import */
  leadINR: number;
  /** Meta WhatsApp blended (marketing-heavy outreach) */
  whatsappINR: number;
  /** SMS (India aggregator) */
  smsINR: number;
  /** Plivo PSTN + ElevenLabs voice — per call minute */
  callMinuteINR: number;
  /** Plivo only (reference) */
  plivoMinuteINR: number;
  /** ElevenLabs Agents only (reference) */
  elevenLabsMinuteINR: number;
  /** Assumed average talk+ring minutes per AI call */
  avgCallMinutes: number;
  /** SMTP / Resend per email */
  emailINR: number;
  /** LLM tokens for assistant (per 1k tokens) */
  assistantPer1kINR: number;
  /** Meta marketing template (reference) */
  whatsappMarketingINR: number;
  /** Meta utility template (reference) */
  whatsappUtilityINR: number;
}

export const DEFAULT_UNIT_COSTS: UnitCosts = {
  leadINR: PROVIDER_COGS_INR.lead,
  whatsappINR: PROVIDER_COGS_INR.whatsappBlend,
  whatsappMarketingINR: PROVIDER_COGS_INR.whatsappMarketing,
  whatsappUtilityINR: PROVIDER_COGS_INR.whatsappUtility,
  smsINR: PROVIDER_COGS_INR.sms,
  callMinuteINR: PROVIDER_COGS_INR.callMinute,
  plivoMinuteINR: PROVIDER_COGS_INR.plivoPerMinute,
  elevenLabsMinuteINR: PROVIDER_COGS_INR.elevenLabsPerMinute,
  avgCallMinutes: PROVIDER_COGS_INR.avgCallMinutes,
  emailINR: PROVIDER_COGS_INR.email,
  assistantPer1kINR: PROVIDER_COGS_INR.assistantPer1k,
};

export const COSTS_STORAGE_KEY = "salesos.admin.unitCosts.v2";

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
  /** Call count — COGS uses avgCallMinutes each */
  calls: number;
  /** Optional: total talk minutes if known */
  callMinutes?: number;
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
  const callMins = usage.callMinutes ?? usage.calls * costs.avgCallMinutes;
  const leads = usage.leads * costs.leadINR;
  const whatsapp = usage.whatsapp * costs.whatsappINR;
  const sms = usage.sms * costs.smsINR;
  const calls = callMins * costs.callMinuteINR;
  const emails = usage.emails * costs.emailINR;
  const assistant = (usage.assistantTokens / 1000) * costs.assistantPer1kINR;
  const total = leads + whatsapp + sms + calls + emails + assistant;
  return { leads, whatsapp, sms, calls, emails, assistant, total };
}

/** Suggested retail = COGS × (1 + markup%/100). */
export function suggestedPrice(cogs: number, markupPct: number): number {
  return cogs * (1 + Math.max(0, markupPct) / 100);
}

/** Credits a usage snapshot would burn at current rates. */
export function estimateCredits(usage: UsageSnapshot, avgCallMinutes = PROVIDER_COGS_INR.avgCallMinutes): number {
  const mins = usage.callMinutes ?? usage.calls * avgCallMinutes;
  return (
    creditsFor("callsMade", mins) +
    creditsFor("messagesSent", usage.whatsapp) +
    creditsFor("emailsSent", usage.emails) +
    creditsFor("smsSent", usage.sms) +
    creditsFor("leadsScraped", usage.leads) +
    creditsFor("assistantTokens", usage.assistantTokens)
  );
}

export { CREDIT_RATES };
export type { UsageCreditField };
