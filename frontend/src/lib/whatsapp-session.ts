/** Meta Cloud API: free-form messages are only allowed within 24h of the lead's last reply. */

export const WA_CUSTOMER_WINDOW_MS = 24 * 60 * 60 * 1000;

type Msg = { role?: string; timestamp?: string | Date };

/** True when an agent free-form WhatsApp send is blocked and a template must be used. */
export function whatsappNeedsTemplate(messages: Msg[] | null | undefined, now = Date.now()): boolean {
  const list = messages ?? [];
  let lastLeadAt = 0;
  for (const m of list) {
    if (m.role !== "lead") continue;
    const t = m.timestamp ? new Date(m.timestamp).getTime() : 0;
    if (Number.isFinite(t) && t > lastLeadAt) lastLeadAt = t;
  }
  if (!lastLeadAt) return true; // never replied — templates only
  return now - lastLeadAt > WA_CUSTOMER_WINDOW_MS;
}

export function whatsappSessionHint(needsTemplate: boolean): string {
  return needsTemplate
    ? "Lead hasn't replied yet (or the 24h window expired). Send an approved Meta template until they reply — then you can chat normally."
    : "Lead replied recently — free-form chat is open.";
}
