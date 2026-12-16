import { SMS_COMING_SOON } from "@/shared/lib/constants/coming-soon";
import { CREDIT_RATES } from "@/shared/lib/credits";

/**
 * Top-ups: prefer unified **credit packs**. Legacy per-feature packs remain for
 * older receipts; new purchases should use credit packs (`field: "credits"`).
 */
export type TopUpField =
  | "credits"
  | "callsMade"
  | "messagesSent"
  | "smsSent"
  | "emailsSent"
  | "leadsScraped"
  | "assistantTokens";

export interface TopUpPack {
  id: string;
  field: TopUpField;
  /** Credits added (field=credits) or legacy feature units. */
  units: number;
  priceINR: number;
}

const ALL_TOPUP_PACKS: TopUpPack[] = [
  // Unified credit wallet packs (primary)
  { id: "credits-500", field: "credits", units: 500, priceINR: 499 },
  { id: "credits-2000", field: "credits", units: 2000, priceINR: 1799 },
  { id: "credits-10000", field: "credits", units: 10000, priceINR: 7999 },
  // Legacy per-feature (hidden from UI when credit packs exist; kept for verify)
  { id: "calls-25", field: "callsMade", units: 25, priceINR: 499 },
  { id: "calls-100", field: "callsMade", units: 100, priceINR: 1799 },
  { id: "whatsapp-500", field: "messagesSent", units: 500, priceINR: 299 },
  { id: "sms-200", field: "smsSent", units: 200, priceINR: 199 },
  { id: "emails-1000", field: "emailsSent", units: 1000, priceINR: 99 },
  { id: "leads-200", field: "leadsScraped", units: 200, priceINR: 399 },
  { id: "assistant-500k", field: "assistantTokens", units: 500000, priceINR: 299 },
];

/** Packs on sale now — credit packs only (SMS legacy hidden). */
export const TOPUP_PACKS: TopUpPack[] = ALL_TOPUP_PACKS.filter(
  (p) => p.field === "credits" || (!(SMS_COMING_SOON && p.field === "smsSent") && false),
);

/** All packs including legacy (verify / admin). */
export const ALL_TOPUP_PACKS_INCLUDING_LEGACY = ALL_TOPUP_PACKS;

export const FEATURE_LABEL: Record<TopUpField, { name: string; unit: string }> = {
  credits: { name: "Credits", unit: "credits" },
  callsMade: { name: "AI calls", unit: "calls" },
  messagesSent: { name: "WhatsApp messages", unit: "messages" },
  smsSent: { name: "SMS", unit: "SMS" },
  emailsSent: { name: "Emails", unit: "emails" },
  leadsScraped: { name: "New leads", unit: "leads" },
  assistantTokens: { name: "AI assistant", unit: "tokens" },
};

export const TOPUP_FIELDS = Object.keys(FEATURE_LABEL) as TopUpField[];

export function findPack(id: string): TopUpPack | undefined {
  return ALL_TOPUP_PACKS.find((p) => p.id === id);
}

export type TopUpCredits = Record<Exclude<TopUpField, "credits">, number> & { credits?: number };

export function emptyCredits(): TopUpCredits {
  return { callsMade: 0, messagesSent: 0, smsSent: 0, emailsSent: 0, leadsScraped: 0, assistantTokens: 0, credits: 0 };
}

/** Rough “what can I buy” copy for a credit pack. */
export function creditPackHint(units: number): string {
  const mins = Math.floor(units / CREDIT_RATES.callMinute);
  const wa = Math.floor(units / CREDIT_RATES.whatsappMessage);
  return `≈ ${mins.toLocaleString("en-IN")} call min or ${wa.toLocaleString("en-IN")} WhatsApp`;
}
