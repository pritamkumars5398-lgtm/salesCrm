/**
 * Unified credit billing.
 *
 * Provider COGS (India, ~Dec 2025 / early 2026 public list prices — tune in Admin):
 *  - Plivo domestic voice: ₹0.38/min (30s pulse)
 *  - ElevenLabs Agents: ~$0.08/min ≈ ₹6.80/min (USD≈₹85)
 *  - Meta WhatsApp Cloud (India): marketing ₹0.7846/msg, utility ₹0.115/msg
 *  - Email (SMTP/Resend): ~₹0.05–0.10/msg
 *  - SMS (India aggregators): ~₹0.20–0.30/msg
 *  - Apify / lead import: ~₹0.50–1.00/lead
 *  - Assistant LLM: ~₹0.10–0.20 per 1k tokens (Groq/cheap models)
 *
 * Sell price ≈ COGS × ~1.8–2.5 with 1 credit ≈ ₹1 at list.
 */

export type CreditAction =
  | "callMinute"
  | "whatsappMessage"
  | "email"
  | "sms"
  | "lead"
  | "assistant1k";

/** Credits charged per unit of each action. */
export const CREDIT_RATES: Record<CreditAction, number> = {
  /** AI voice: Plivo + ElevenLabs — billed per started minute (ceil). */
  callMinute: 20,
  /** WhatsApp outbound message (blend; marketing-heavy outreach). */
  whatsappMessage: 1,
  /** One email sent. */
  email: 1,
  /** One SMS sent. */
  sms: 2,
  /** One scraped/imported lead. */
  lead: 2,
  /** Per 1,000 assistant tokens (ceil). */
  assistant1k: 1,
};

/** Platform unit COGS in INR — source of truth for the pricing calculator. */
export const PROVIDER_COGS_INR = {
  plivoPerMinute: 0.38,
  elevenLabsPerMinute: 6.8,
  /** Combined AI call minute (Plivo + ElevenLabs). */
  callMinute: 7.2,
  whatsappMarketing: 0.7846,
  whatsappUtility: 0.115,
  /** Blended WA for sales outreach (~70% marketing / 30% utility/service). */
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

/**
 * How many credits `amount` units of a usage field costs.
 * - callsMade: `amount` = **minutes** (not call count)
 * - assistantTokens: raw token count (converted to 1k chunks)
 * - others: message/lead counts
 */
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

/** Billable call minutes from seconds (Plivo-style: at least 1 if any talk, ceil). */
export function callMinutesFromSeconds(durationSec: number | null | undefined): number {
  const sec = Math.max(0, Number(durationSec) || 0);
  if (sec <= 0) return 1; // ring/no-answer still reserved as 1 min when we charged a place
  return Math.max(1, Math.ceil(sec / 60));
}

export function creditsForCallSeconds(durationSec: number | null | undefined): number {
  return creditsFor("callsMade", callMinutesFromSeconds(durationSec));
}

/** Human labels for UI. */
export const CREDIT_RATE_LABELS: Record<CreditAction, { label: string; unit: string; credits: number }> = {
  callMinute: { label: "AI call", unit: "minute", credits: CREDIT_RATES.callMinute },
  whatsappMessage: { label: "WhatsApp", unit: "message", credits: CREDIT_RATES.whatsappMessage },
  email: { label: "Email", unit: "email", credits: CREDIT_RATES.email },
  sms: { label: "SMS", unit: "SMS", credits: CREDIT_RATES.sms },
  lead: { label: "New lead", unit: "lead", credits: CREDIT_RATES.lead },
  assistant1k: { label: "AI assistant", unit: "1k tokens", credits: CREDIT_RATES.assistant1k },
};
