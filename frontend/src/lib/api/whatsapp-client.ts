import type { Channel, Conversation } from "@/store/types";

interface DeliverWhatsAppParams {
  agentId: string;
  leadId: string;
  phone?: string;
  /** Used for email fallback when WhatsApp fails. */
  email?: string;
  leadName?: string;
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

async function resolveLeadEmail(
  leadId: string,
  email?: string,
  leadName?: string,
): Promise<{ email?: string; name?: string }> {
  if (email?.trim()) return { email: email.trim(), name: leadName };
  try {
    const res = await fetch(`/api/leads/${leadId}`);
    if (!res.ok) return { email: undefined, name: leadName };
    const lead = await res.json();
    return {
      email: typeof lead?.email === "string" ? lead.email.trim() : undefined,
      name: typeof lead?.fullName === "string" ? lead.fullName : leadName,
    };
  } catch {
    return { email: undefined, name: leadName };
  }
}

/** When WhatsApp fails, try email if the lead has an address. */
async function tryEmailFallback({
  agentId,
  leadId,
  email,
  leadName,
  text,
  waError,
  setConversations,
  showToast,
}: {
  agentId: string;
  leadId: string;
  email?: string;
  leadName?: string;
  text: string;
  waError: string;
  setConversations: (leadId: string, convos: Conversation[]) => void;
  showToast: (msg: string, type?: "success" | "error") => void;
}): Promise<boolean> {
  const resolved = await resolveLeadEmail(leadId, email, leadName);
  const to = resolved.email;
  if (!to) return false;

  const first = (resolved.name || "there").split(" ")[0] || "there";
  const subject = `Following up, ${first}`;
  const body = `${text}\n\n---\n(Sent by email because WhatsApp delivery failed: ${waError})`;
  const content = `Subject: ${subject}\n\n${body}`;

  try {
    await fetch("/api/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        leadId,
        agentId,
        channel: "email",
        role: "agent",
        content,
      }),
    }).catch(() => null);

    const emailRes = await fetch("/api/email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ agentId, to, subject, body }),
    });
    const data = await emailRes.json().catch(() => ({}));
    if (!emailRes.ok) {
      showToast(
        `WhatsApp failed (${waError}). Email fallback also failed: ${data.error || "unknown error"}`,
        "error",
      );
      return false;
    }

    const convoRes = await fetch(`/api/conversations?leadId=${leadId}`).catch(() => null);
    if (convoRes?.ok) setConversations(leadId, await convoRes.json());

    showToast(`WhatsApp failed — emailed ${to} instead`, "success");
    return true;
  } catch {
    showToast(`WhatsApp failed (${waError}). Email fallback also failed.`, "error");
    return false;
  }
}

/**
 * Send or retry a WhatsApp message and persist deliveryStatus ("sent" | "failed")
 * on the conversation message so failed bubbles show a Retry action.
 * On failure, falls back to email when the lead has an email address.
 */
export async function deliverWhatsAppMessage({
  agentId,
  leadId,
  phone,
  email,
  leadName,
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

  const failAndMaybeEmail = async (error: string) => {
    const emailed = await tryEmailFallback({
      agentId,
      leadId,
      email,
      leadName,
      text,
      waError: error,
      setConversations,
      showToast,
    });
    await markStatus({
      deliveryStatus: "failed",
      error: emailed ? `${error} · emailed fallback` : error,
      emailFallback: emailed,
    });
  };

  if (!phone) {
    const error = "Lead has no phone number";
    // Still try email if we have it
    const emailed = await tryEmailFallback({
      agentId,
      leadId,
      email,
      leadName,
      text,
      waError: error,
      setConversations,
      showToast,
    });
    if (!emailed) showToast(error, "error");
    await markStatus({ deliveryStatus: "failed", error: emailed ? `${error} · emailed fallback` : error, emailFallback: emailed });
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
      await failAndMaybeEmail(data.error ?? "WhatsApp send failed");
      return;
    }
    showToast(templateName ? `Template "${templateName}" sent to ${phone}` : `WhatsApp message sent to ${phone}`);
    await markStatus({
      deliveryStatus: "sent",
      error: "",
      ...(templateName ? { templateName, templateLanguage: templateLanguage || "en_US" } : {}),
    });
  } catch {
    await failAndMaybeEmail("WhatsApp send failed");
  }
}
