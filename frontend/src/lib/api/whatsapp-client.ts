import type { Channel, Conversation } from "@/store/types";

interface DeliverWhatsAppParams {
  agentId: string;
  leadId: string;
  phone?: string;
  text: string;
  messageIndex: number;
  /** Meta Cloud API first-message template (outside the 24h window). */
  templateName?: string;
  templateLanguage?: string;
  templateParams?: string[];
  updateMessageMeta: (leadId: string, channel: Channel, messageIndex: number, meta: Record<string, unknown>) => void;
  setConversations: (leadId: string, convos: Conversation[]) => void;
  showToast: (msg: string, type?: "success" | "error") => void;
}

async function persistMessageMeta(leadId: string, channel: Channel, messageIndex: number, meta: Record<string, unknown>) {
  await fetch("/api/conversations", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ leadId, channel, messageIndex, meta }),
  }).catch(() => {});
}

/**
 * Send or retry a WhatsApp message and persist deliveryStatus ("sent" | "failed")
 * on the conversation message so failed bubbles show a Retry action.
 */
export async function deliverWhatsAppMessage({
  agentId,
  leadId,
  phone,
  text,
  messageIndex,
  templateName,
  templateLanguage,
  templateParams,
  updateMessageMeta,
  setConversations,
  showToast,
}: DeliverWhatsAppParams) {
  const markStatus = async (meta: Record<string, unknown>) => {
    if (messageIndex >= 0) {
      updateMessageMeta(leadId, "whatsapp", messageIndex, meta);
      await persistMessageMeta(leadId, "whatsapp", messageIndex, meta);
      const convoRes = await fetch(`/api/conversations?leadId=${leadId}`).catch(() => null);
      if (convoRes?.ok) setConversations(leadId, await convoRes.json());
    }
  };

  if (!phone) {
    const error = "Lead has no phone number";
    showToast(error, "error");
    await markStatus({ deliveryStatus: "failed", error });
    return;
  }

  await markStatus({ deliveryStatus: "sending", error: "" });

  try {
    const waSendRes = await fetch("/api/whatsapp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        agentId,
        leadId,
        to: phone,
        text,
        ...(templateName
          ? {
              templateName,
              templateLanguage: templateLanguage || "en_US",
              templateParams: templateParams || [],
            }
          : {}),
      }),
    });
    const data = await waSendRes.json().catch(() => ({}));
    if (!waSendRes.ok) {
      const error = data.error ?? "WhatsApp send failed";
      showToast(error, "error");
      await markStatus({ deliveryStatus: "failed", error });
      return;
    }
    showToast(templateName ? `Template "${templateName}" sent to ${phone}` : `WhatsApp message sent to ${phone}`);
    await markStatus({
      deliveryStatus: "sent",
      error: "",
      ...(templateName ? { templateName, templateLanguage: templateLanguage || "en_US" } : {}),
    });
  } catch {
    const error = "WhatsApp send failed";
    showToast(error, "error");
    await markStatus({ deliveryStatus: "failed", error });
  }
}
