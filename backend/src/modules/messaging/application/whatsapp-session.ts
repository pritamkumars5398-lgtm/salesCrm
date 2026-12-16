import { Types } from "mongoose";
import { Conversation } from "@/infrastructure/db/models/Conversation";

/** Meta Cloud API: free-form only within 24h of the lead's last WhatsApp reply. */
export const WA_CUSTOMER_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * True when an agent free-form WhatsApp send is blocked and a template (or
 * another channel) must be used instead.
 */
export async function whatsappNeedsTemplateForLead(
  agentId: string,
  leadId?: string | Types.ObjectId | null,
  now = Date.now(),
): Promise<boolean> {
  if (!leadId || !Types.ObjectId.isValid(String(leadId))) return true;
  const convo = await Conversation.findOne({
    agentId,
    leadId,
    channel: "whatsapp",
  })
    .select("messages.role messages.timestamp")
    .lean();
  const msgs = (convo?.messages ?? []) as { role?: string; timestamp?: Date }[];
  let lastLeadAt = 0;
  for (const m of msgs) {
    if (m.role !== "lead") continue;
    const t = m.timestamp ? new Date(m.timestamp).getTime() : 0;
    if (Number.isFinite(t) && t > lastLeadAt) lastLeadAt = t;
  }
  if (!lastLeadAt) return true;
  return now - lastLeadAt > WA_CUSTOMER_WINDOW_MS;
}
