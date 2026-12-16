/**
 * Unified credit billing (keep in sync with backend/src/shared/lib/credits.ts).
 *
 * Provider COGS (India): Plivo ₹0.38/min + ElevenLabs ~₹6.80/min;
 * Meta WA marketing ₹0.78 / utility ₹0.12; email/SMS/leads as listed in Admin → Pricing.
 */

export type CreditAction =
  | "callMinute"
  | "whatsappMessage"
  | "email"
  | "sms"
  | "lead"
  | "assistant1k";

export const CREDIT_RATES: Record<CreditAction, number> = {
  callMinute: 20,
  whatsappMessage: 1,
  email: 1,
  sms: 2,
  lead: 2,
  assistant1k: 1,
};

export const PROVIDER_COGS_INR = {
  plivoPerMinute: 0.38,
  elevenLabsPerMinute: 6.8,
  callMinute: 7.2,
  whatsappMarketing: 0.7846,
  whatsappUtility: 0.115,
  whatsappBlend: 0.58,
  email: 0.08,
  sms: 0.25,
  lead: 0.8,
  assistantPer1k: 0.15,
  avgCallMinutes: 3,
} as const;

export type UsageCreditField =
  | "callsMade"
  | "messagesSent"
  | "emailsSent"
  | "smsSent"
  | "leadsScraped"
  | "assistantTokens";

export function creditsFor(field: UsageCreditField, amount: number): number {
  const n = Math.max(0, Number(amount) || 0);
  if (n <= 0) return 0;
  switch (field) {
    case "callsMade":
      return Math.ceil(n) * CREDIT_RATES.callMinute;
    case "messagesSent":
      return Math.ceil(n) * CREDIT_RATES.whatsappMessage;
    case "emailsSent":
      return Math.ceil(n) * CREDIT_RATES.email;
    case "smsSent":
      return Math.ceil(n) * CREDIT_RATES.sms;
    case "leadsScraped":
      return Math.ceil(n) * CREDIT_RATES.lead;
    case "assistantTokens":
      return Math.ceil(n / 1000) * CREDIT_RATES.assistant1k;
    default:
      return 0;
  }
}

export function callMinutesFromSeconds(durationSec: number | null | undefined): number {
  const sec = Math.max(0, Number(durationSec) || 0);
  if (sec <= 0) return 1;
  return Math.max(1, Math.ceil(sec / 60));
}

export function creditsForCallSeconds(durationSec: number | null | undefined): number {
  return creditsFor("callsMade", callMinutesFromSeconds(durationSec));
}

export const CREDIT_RATE_LABELS: Record<CreditAction, { label: string; unit: string; credits: number }> = {
  callMinute: { label: "AI call", unit: "minute", credits: CREDIT_RATES.callMinute },
  whatsappMessage: { label: "WhatsApp", unit: "message", credits: CREDIT_RATES.whatsappMessage },
  email: { label: "Email", unit: "email", credits: CREDIT_RATES.email },
  sms: { label: "SMS", unit: "SMS", credits: CREDIT_RATES.sms },
  lead: { label: "New lead", unit: "lead", credits: CREDIT_RATES.lead },
  assistant1k: { label: "AI assistant", unit: "1k tokens", credits: CREDIT_RATES.assistant1k },
};
