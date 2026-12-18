/**
 * Platform unit costs (USD $) used by the admin Cost & Margin calculator.
 * Tunable in Admin → Cost & Margin; values persist in localStorage.
 */
import { PROVIDER_COGS_INR, CREDIT_RATES, creditsFor, type UsageCreditField } from "@/lib/credits";

const USD_INR_REF = 85;
const r4 = (n: number) => Math.round((n / USD_INR_REF) * 10000) / 10000;

export interface UnitCosts {
  /** Apify / lead import (USD) */
  leadUSD: number;
  /** Meta WhatsApp blended (USD) */
  whatsappUSD: number;
  /** SMS (USD) */
  smsUSD: number;
  /** Plivo PSTN + ElevenLabs voice — per call minute (USD) */
  callMinuteUSD: number;
  /** Plivo only (USD) */
  plivoMinuteUSD: number;
  /** ElevenLabs Agents only (USD) */
  elevenLabsMinuteUSD: number;
  /** Assumed average talk+ring minutes per AI call */
  avgCallMinutes: number;
  /** SMTP / Resend per email (USD) */
  emailUSD: number;
  /** LLM tokens for assistant (per 1k tokens, USD) */
  assistantPer1kUSD: number;
  /** Meta marketing template (USD) */
  whatsappMarketingUSD: number;
  /** Meta utility template (USD) */
  whatsappUtilityUSD: number;
}

export const DEFAULT_UNIT_COSTS: UnitCosts = {
  leadUSD: r4(PROVIDER_COGS_INR.lead),
  whatsappUSD: r4(PROVIDER_COGS_INR.whatsappBlend),
  whatsappMarketingUSD: r4(PROVIDER_COGS_INR.whatsappMarketing),
  whatsappUtilityUSD: r4(PROVIDER_COGS_INR.whatsappUtility),
  smsUSD: r4(PROVIDER_COGS_INR.sms),
  callMinuteUSD: r4(PROVIDER_COGS_INR.callMinute),
  plivoMinuteUSD: r4(PROVIDER_COGS_INR.plivoPerMinute),
  elevenLabsMinuteUSD: 0.08,
  avgCallMinutes: PROVIDER_COGS_INR.avgCallMinutes,
  emailUSD: r4(PROVIDER_COGS_INR.email),
  assistantPer1kUSD: r4(PROVIDER_COGS_INR.assistantPer1k),
};

export const COSTS_STORAGE_KEY = "salesos.admin.unitCosts.usd.v1";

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
  const leads = usage.leads * costs.leadUSD;
  const whatsapp = usage.whatsapp * costs.whatsappUSD;
  const sms = usage.sms * costs.smsUSD;
  const calls = callMins * costs.callMinuteUSD;
  const emails = usage.emails * costs.emailUSD;
  const assistant = (usage.assistantTokens / 1000) * costs.assistantPer1kUSD;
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
