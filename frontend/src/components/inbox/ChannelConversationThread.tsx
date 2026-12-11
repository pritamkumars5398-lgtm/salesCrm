"use client";
import { crmFetch } from "@/lib/api/client";
import { useEffect, useState, useRef } from "react";
import {
  IconRobot, IconBrandWhatsapp, IconMail, IconMessage, IconSend,
  IconAlertCircle, IconCalendarCheck, IconRefresh, IconLoader2, IconPaperclip, IconPhoto,
  IconTemplate, IconX,
} from "@tabler/icons-react";
import { useAppStore } from "@/store/useAppStore";
import type { Channel, Lead } from "@/store/types";
import Avatar from "@/components/ui/Avatar";
import WAConvo from "@/components/drawer/WAConvo";
import { deliverWhatsAppMessage } from "@/lib/api/whatsapp-client";
import EmailConvo from "@/components/drawer/EmailConvo";
import SMSConvo from "@/components/drawer/SMSConvo";
import { whatsappNeedsTemplate, whatsappSessionHint } from "@/lib/whatsapp-session";

interface WaTemplate {
  id: string;
  name: string;
  status: string;
  language: string;
  category: string;
  headerText?: string;
  bodyText?: string;
  footerText?: string;
  paramCount: number;
}

function fillTemplatePreview(body: string, params: string[]) {
  return body.replace(/\{\{(\d+)\}\}/g, (_, n) => {
    const idx = Number(n) - 1;
    return params[idx]?.trim() || `{{${n}}}`;
  });
}

const REPLY_HINTS: Record<string, { icon: React.ElementType; color: string; label: string }> = {
  whatsapp: { icon: IconBrandWhatsapp, color: "#22c97a", label: "Sending via WhatsApp" },
  email: { icon: IconMail, color: "#4dabf7", label: "Sending via Email" },
  sms: { icon: IconMessage, color: "#cc99ff", label: "Sending via SMS" },
};

interface Props {
  lead: Lead;
  channel: Channel;
  onSent?: () => void;
}

export default function ChannelConversationThread({ lead, channel, onSent }: Props) {
  const {
    conversations, setConversations, appendMessage, updateMessageMeta,
    updateLead, activeAgent, showToast,
  } = useAppStore();

  const [agentOn, setAgentOn] = useState(lead.agentEnabled);
  const [replyText, setReplyText] = useState("");
  const [emailSubject, setEmailSubject] = useState("");
  const [sending, setSending] = useState(false);
  const [marking, setMarking] = useState(false);
  const [sendAs, setSendAs] = useState<"agent" | "lead">("agent");
  const [syncing, setSyncing] = useState(false);
  const [isReplying, setIsReplying] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const [agentTyping, setAgentTyping] = useState(false);
  const [leadTyping, setLeadTyping] = useState(false);

  const isCurrentlyTyping = useRef(false);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [isLocked, setIsLocked] = useState(false);

  const [showTemplates, setShowTemplates] = useState(false);
  const [waTemplates, setWaTemplates] = useState<WaTemplate[]>([]);
  const [waTemplatesLoading, setWaTemplatesLoading] = useState(false);
  const [waTemplatesError, setWaTemplatesError] = useState("");
  const [selectedTemplate, setSelectedTemplate] = useState<string>("");
  const [templateParams, setTemplateParams] = useState<string[]>([]);
  const [sendingTemplate, setSendingTemplate] = useState(false);

  useEffect(() => {
    if (!activeAgent || !channel) return;
    crmFetch(`/api/usage?agentId=${activeAgent._id}`)
      .then((r) => r.json())
      .then((d) => {
         const { plan, usage } = d;
         if (channel === "whatsapp" && plan.limits.messagesPerMonth !== -1 && usage.messagesSent >= plan.limits.messagesPerMonth) {
           setIsLocked(true);
         } else if (channel === "email" && plan.limits.emailsPerMonth !== -1 && usage.emailsSent >= plan.limits.emailsPerMonth) {
           setIsLocked(true);
         } else if (channel === "sms" && plan.limits.smsPerMonth !== -1 && usage.smsSent >= plan.limits.smsPerMonth) {
           setIsLocked(true);
         } else {
           setIsLocked(false);
         }
      })
      .catch(() => {});
  }, [activeAgent?._id, channel, conversations]);

  const sendTypingStatus = async (isTyping: boolean) => {
    if (!lead || !activeAgent) return;
    try {
      await crmFetch("/api/conversations/typing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadId: lead._id, role: sendAs, isTyping, by: "user" }),
      });
    } catch (err) {
      console.error("Failed to send typing status", err);
    }
  };

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast("File is too large. Max size is 5MB.", "error");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    setUploading(true);
    const formData = new FormData();
    formData.append("file", file);
    try {
      const res = await crmFetch("/api/upload", { method: "POST", body: formData });
      if (!res.ok) throw new Error("Upload failed");
      const data = await res.json();
      if (channel === "email") {
        setReplyText(prev => prev + (prev ? "\n\n" : "") + data.url);
      } else {
        await sendReply(data.url);
      }
    } catch {
      showToast("Failed to upload image. Please try again.", "error");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  // Reset local UI state whenever the selected lead changes
  useEffect(() => {
    setAgentOn(lead.agentEnabled);
    setSendAs("agent");
    setReplyText("");
    if (textareaRef.current) textareaRef.current.style.height = "auto";
    setEmailSubject("");
    setAgentTyping(false);
    setLeadTyping(false);
    isCurrentlyTyping.current = false;
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    setUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, [lead._id]);

  // Fetch + live updates for the selected lead's thread
  useEffect(() => {
    let cancelled = false;
    let emailSyncInFlight = false;

    const loadData = async () => {
      try {
        const [convoRes, leadRes] = await Promise.all([
          crmFetch(`/api/conversations?leadId=${lead._id}`),
          crmFetch(`/api/leads/${lead._id}`),
        ]);
        if (cancelled) return;
        if (convoRes.ok) setConversations(lead._id, await convoRes.json());
        if (leadRes.ok) updateLead(lead._id, await leadRes.json());
      } catch {
        // next tick will retry
      }
    };

    // Same IMAP pull as the refresh button - without toasts - so new customer
    // emails show up while this thread is open.
    const silentEmailSync = async () => {
      if (channel !== "email" || emailSyncInFlight || cancelled) return;
      emailSyncInFlight = true;
      try {
        const res = await crmFetch(`/api/conversations/sync?leadId=${lead._id}`);
        const data = await res.json().catch(() => null);
        if (!cancelled && res.ok && data?.count > 0) {
          await loadData();
          onSent?.();
        }
      } catch {
        // keep polling
      } finally {
        emailSyncInFlight = false;
      }
    };

    void loadData();
    void silentEmailSync();

    const eventSource = new EventSource(`/api/conversations/events?leadId=${lead._id}`);
    eventSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === "message") {
          void loadData();
          onSent?.();
        } else if (data.type === "typing" && data.by !== "user") {
          if (data.role === "agent") setAgentTyping(data.isTyping);
          else if (data.role === "lead") setLeadTyping(data.isTyping);
        }
      } catch (err) {
        console.error("SSE parsing error:", err);
      }
    };
    eventSource.onerror = () => console.warn("SSE connection lost. Retrying connection...");

    const pollId = setInterval(() => {
      void loadData();
      void silentEmailSync();
    }, 5000);

    return () => {
      cancelled = true;
      eventSource.close();
      clearInterval(pollId);
    };
  }, [lead._id, channel]);

  async function toggleAgent(checked: boolean) {
    if (!lead || !activeAgent) return;
    setAgentOn(checked);
    await crmFetch(`/api/leads/${lead._id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ agentEnabled: checked }),
    });
    updateLead(lead._id, { agentEnabled: checked });
    if (!checked) updateLead(lead._id, { status: "in_outreach" });
  }

  async function markAsBooked() {
    if (!lead || marking) return;
    setMarking(true);
    try {
      const res = await crmFetch(`/api/leads/${lead._id}/mark-booked`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!res.ok) throw new Error("Failed");
      updateLead(lead._id, { status: "meeting_booked" });
      showToast(`Meeting booked for ${lead.fullName}!`, "success");
    } catch {
      showToast("Failed to mark as booked", "error");
    } finally {
      setMarking(false);
    }
  }

  async function syncEmails() {
    if (!lead || syncing) return;
    setSyncing(true);
    showToast("Checking inbox for replies...");
    try {
      const res = await crmFetch(`/api/conversations/sync?leadId=${lead._id}`);
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error ?? "Failed to sync inbox", "error");
      } else if (data.count > 0) {
        showToast(`Synced! Found ${data.count} new reply email(s).`, "success");
        const convoRes = await crmFetch(`/api/conversations?leadId=${lead._id}`);
        if (convoRes.ok) setConversations(lead._id, await convoRes.json());
        const leadRes = await crmFetch(`/api/leads/${lead._id}`);
        if (leadRes.ok) updateLead(lead._id, await leadRes.json());
        onSent?.();
      } else {
        showToast("Inbox checked. No new replies.");
      }
    } catch {
      showToast("Inbox sync failed", "error");
    } finally {
      setSyncing(false);
    }
  }

  async function openTemplatePicker() {
    if (!activeAgent || channel !== "whatsapp") return;
    setShowTemplates(true);
    setWaTemplatesLoading(true);
    setWaTemplatesError("");
    try {
      const res = await crmFetch(`/api/whatsapp/templates?agentId=${activeAgent._id}`);
      const data = await res.json().catch(() => ({}));
      const list = Array.isArray(data.templates) ? (data.templates as WaTemplate[]) : [];
      setWaTemplates(list);
      if (data.error) setWaTemplatesError(String(data.error));
      else if (!list.length) setWaTemplatesError("No Meta templates found. Add an approved template in Meta Business Manager.");
    } catch {
      setWaTemplatesError("Couldn't load templates.");
      setWaTemplates([]);
    } finally {
      setWaTemplatesLoading(false);
    }
  }

  function pickTemplate(t: WaTemplate) {
    if (t.status !== "APPROVED") return;
    const already = selectedTemplate === t.name;
    setSelectedTemplate(already ? "" : t.name);
    if (already) {
      setTemplateParams([]);
      return;
    }
    // Sensible defaults for first-time outreach variables
    const defaults = Array.from({ length: t.paramCount }, (_, i) => {
      if (i === 0) return lead.fullName?.split(" ")[0] || lead.company || "";
      if (i === 1) return lead.company || activeAgent?.name || "";
      return "";
    });
    setTemplateParams(defaults);
  }

  async function sendSelectedTemplate() {
    if (!activeAgent || !lead || sendingTemplate || isLocked) return;
    const tpl = waTemplates.find((t) => t.name === selectedTemplate);
    if (!tpl) {
      showToast("Pick a template first", "error");
      return;
    }
    if (!lead.phone) {
      showToast("Lead has no phone number", "error");
      return;
    }
    const params = Array.from({ length: tpl.paramCount }, (_, i) => templateParams[i] ?? "");
    if (params.some((p) => !String(p).trim())) {
      showToast("Fill every template variable before sending", "error");
      return;
    }

    const preview = fillTemplatePreview(tpl.bodyText || tpl.name, params);
    const content = preview || `[Template: ${tpl.name}]`;

    setSendingTemplate(true);
    appendMessage(lead._id, "whatsapp", {
      role: "agent",
      content,
      timestamp: new Date().toISOString(),
      meta: { templateName: tpl.name, deliveryStatus: "sending" },
    });

    try {
      const res = await crmFetch("/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId: lead._id,
          agentId: activeAgent._id,
          channel: "whatsapp",
          role: "agent",
          content,
        }),
      });

      let savedIndex = -1;
      if (res.ok) {
        const savedConvo = await res.json().catch(() => null);
        savedIndex = Array.isArray(savedConvo?.messages) ? savedConvo.messages.length - 1 : -1;
        const convoRes = await crmFetch(`/api/conversations?leadId=${lead._id}`);
        if (convoRes.ok) setConversations(lead._id, await convoRes.json());
        const leadRes = await crmFetch(`/api/leads/${lead._id}`);
        if (leadRes.ok) updateLead(lead._id, await leadRes.json());
        onSent?.();
      }

      await deliverWhatsAppMessage({
        agentId: activeAgent._id,
        leadId: lead._id,
        phone: lead.phone,
        email: lead.email,
        leadName: lead.fullName,
        text: content,
        messageIndex: savedIndex,
        templateName: tpl.name,
        templateLanguage: tpl.language,
        templateParams: params,
        updateMessageMeta,
        setConversations,
        showToast,
      });

      setShowTemplates(false);
      setSelectedTemplate("");
      setTemplateParams([]);
    } catch {
      showToast("Failed to send template", "error");
    } finally {
      setSendingTemplate(false);
    }
  }

  async function sendReply(customText?: string) {
    const textToSubmit = customText || replyText;
    if (!textToSubmit.trim() || !lead || !activeAgent || sending) return;
    const content = textToSubmit.trim();
    const role = sendAs;
    const subject = emailSubject.trim();

    // Meta: free-form agent WhatsApp only after the lead replies (24h window).
    if (channel === "whatsapp" && role === "agent") {
      const msgs = (conversations[lead._id] ?? []).find((c) => c.channel === "whatsapp")?.messages ?? [];
      if (whatsappNeedsTemplate(msgs)) {
        showToast("Use a WhatsApp template until the lead replies", "error");
        void openTemplatePicker();
        return;
      }
    }

    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    isCurrentlyTyping.current = false;
    sendTypingStatus(false);

    if (!customText) {
      setReplyText("");
      if (textareaRef.current) textareaRef.current.style.height = "auto";
    }
    if (channel === "email") setEmailSubject("");
    setSending(true);

    const savedContent = (channel === "email" && subject) ? `Subject: ${subject}\n\n${content}` : content;

    appendMessage(lead._id, channel, { role, content: savedContent, timestamp: new Date().toISOString() });

    try {
      const res = await crmFetch("/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadId: lead._id, agentId: activeAgent._id, channel, role, content: savedContent }),
      });

      let savedIndex = -1;
      if (res.ok) {
        const savedConvo = await res.json().catch(() => null);
        savedIndex = Array.isArray(savedConvo?.messages) ? savedConvo.messages.length - 1 : -1;
        const convoRes = await crmFetch(`/api/conversations?leadId=${lead._id}`);
        if (convoRes.ok) setConversations(lead._id, await convoRes.json());
        const leadRes = await crmFetch(`/api/leads/${lead._id}`);
        if (leadRes.ok) updateLead(lead._id, await leadRes.json());
        onSent?.();
      }

      if (role === "agent" && channel === "email") {
        if (!lead.email) {
          showToast("Lead has no email address", "error");
        } else {
          const finalSubject = subject || `Hi ${lead.fullName.split(" ")[0]}, a message for you`;
          const emailSendRes = await crmFetch("/api/email", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ agentId: activeAgent._id, to: lead.email, subject: finalSubject, body: content }),
          });
          const data = await emailSendRes.json();
          if (!emailSendRes.ok) showToast(data.error ?? "Email send failed", "error");
          else showToast(`Email sent to ${lead.email}`);
        }
      } else if (role === "agent" && channel === "whatsapp") {
        await deliverWhatsAppMessage({
          agentId: activeAgent._id,
          leadId: lead._id,
          phone: lead.phone,
          email: lead.email,
          leadName: lead.fullName,
          text: content,
          messageIndex: savedIndex,
          updateMessageMeta,
          setConversations,
          showToast,
        });
      } else if (role === "agent" && channel === "sms") {
        if (!lead.phone) {
          showToast("Lead has no phone number", "error");
        } else {
          const smsSendRes = await crmFetch("/api/sms/send", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ agentId: activeAgent._id, to: lead.phone, text: content }),
          });
          const data = await smsSendRes.json();
          if (!smsSendRes.ok) showToast(data.error ?? "SMS send failed", "error");
          else showToast(`SMS message sent to ${lead.phone}`);
        }
      }
    } catch {
      showToast("Failed to send", "error");
    } finally {
      setSending(false);
    }
  }

  const convos = conversations[lead._id] ?? [];
  const currentConvo = convos.find((c) => c.channel === channel);
  const waMessages = currentConvo?.messages ?? [];
  // Templates required until the lead replies (and again after the 24h Meta window).
  const needsWaTemplate = channel === "whatsapp" && whatsappNeedsTemplate(waMessages);
  const activeWaTemplate = waTemplates.find((t) => t.name === selectedTemplate) ?? null;
  const hint = REPLY_HINTS[channel] ?? REPLY_HINTS.whatsapp;

  function closeTemplatePopup() {
    setShowTemplates(false);
    setSelectedTemplate("");
    setTemplateParams([]);
  }

  useEffect(() => {
    if (!showTemplates) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeTemplatePopup(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showTemplates]);

  return (
    <>
    <div className="flex flex-col h-full" style={{ background: "var(--color-bg2)" }}>
      {/* Topbar */}
      <div className="flex items-center gap-2 px-4 py-2.5 flex-shrink-0 border-b" style={{ borderColor: "var(--color-bg4)" }}>
        <Avatar name={lead.fullName} size="md" />
        <div className="flex-1 min-w-0">
          <div className="text-[13.5px] font-semibold truncate" style={{ color: "var(--color-text)" }}>{lead.fullName}</div>
          <div className="text-[11px] truncate" style={{ color: "var(--color-text3)" }}>
            {channel === "email" ? lead.email : lead.phone} {lead.company ? `· ${lead.company}` : ""}
          </div>
        </div>
        {lead.status === "replied" && (
          <button
            onClick={markAsBooked}
            disabled={marking}
            className="inline-flex items-center justify-center gap-1 rounded-md text-[10.5px] font-semibold text-white whitespace-nowrap transition-all duration-150 hover:brightness-105 flex-shrink-0"
            style={{ padding: "4px 8px", background: marking ? "#9ca3af" : "linear-gradient(135deg,#1f7a3a,#2f9b4a)", cursor: marking ? "wait" : "pointer", border: "none" }}
          >
            <IconCalendarCheck size={11} />
            {marking ? "Booking..." : "Mark Booked"}
          </button>
        )}
        {channel === "email" && (
          <button
            onClick={syncEmails}
            disabled={syncing}
            title="Sync inbox for new replies"
            className="p-1.5 rounded-md transition-colors hover:bg-[var(--color-bg3)] flex items-center justify-center flex-shrink-0 border-none bg-transparent"
            style={{ color: "var(--color-text3)", cursor: syncing ? "wait" : "pointer" }}
          >
            <IconRefresh size={15} className={syncing ? "animate-spin" : ""} />
          </button>
        )}
      </div>

      {/* Agent toggle */}
      <div className="flex items-center justify-between px-4 py-2 border-b flex-shrink-0" style={{ background: "var(--color-bg3)", borderColor: "var(--color-bg4)" }}>
        <div className="flex items-center gap-1.5 text-[12px]">
          <IconRobot size={14} style={{ color: agentOn ? "#22c97a" : "#ff6b6b" }} />
          <span style={{ color: agentOn ? "#22c97a" : "#ff6b6b", fontWeight: 500 }}>{agentOn ? "Agent active" : "Agent paused"}</span>
          <span style={{ color: "var(--color-text3)", fontSize: 11.5 }}>{agentOn ? "- active" : "- manual"}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-mono" style={{ color: agentOn ? "#22c97a" : "#ff6b6b" }}>{agentOn ? "ON" : "OFF"}</span>
          <label className="relative w-9 h-5 shrink-0">
            <input type="checkbox" className="peer sr-only" checked={agentOn} onChange={(e) => toggleAgent(e.target.checked)} />
            <div className="absolute inset-0 bg-slate-300 rounded-full cursor-pointer transition-colors duration-300 ease-in-out border border-black/5 shadow-inner peer-checked:bg-emerald-500 peer-checked:border-transparent before:content-[''] before:absolute before:w-[14px] before:h-[14px] before:left-[2px] before:top-[3px] before:bg-bg2 before:rounded-full before:transition-transform before:duration-300 before:ease-in-out before:shadow-sm peer-checked:before:translate-x-[16px]" />
          </label>
        </div>
      </div>

      {/* Conversation body */}
      <div className="flex-1 overflow-hidden">
        {channel === "whatsapp" && (
          <WAConvo
            messages={currentConvo?.messages ?? []}
            lead={lead}
            agentTyping={agentTyping}
            leadTyping={leadTyping}
            onRetry={(msg, index) => {
              if (!activeAgent) return;
              if (whatsappNeedsTemplate(waMessages) && !msg.meta?.templateName) {
                showToast("Use a WhatsApp template until the lead replies", "error");
                void openTemplatePicker();
                return;
              }
              deliverWhatsAppMessage({
                agentId: activeAgent._id,
                leadId: lead._id,
                phone: lead.phone,
                email: lead.email,
                leadName: lead.fullName,
                text: msg.content,
                messageIndex: index,
                templateName: typeof msg.meta?.templateName === "string" ? msg.meta.templateName : undefined,
                templateLanguage: typeof msg.meta?.templateLanguage === "string" ? msg.meta.templateLanguage : undefined,
                updateMessageMeta,
                setConversations,
                showToast,
              });
            }}
          />
        )}
        {channel === "email" && <EmailConvo messages={currentConvo?.messages ?? []} lead={lead} agentTyping={agentTyping} leadTyping={leadTyping} />}
        {channel === "sms" && <SMSConvo messages={currentConvo?.messages ?? []} lead={lead} agentTyping={agentTyping} leadTyping={leadTyping} />}
      </div>

      {/* Reply box */}
      <div className="flex-shrink-0 border-t p-2.5" style={{ borderColor: "var(--color-bg4)", background: "var(--color-bg2)" }}>
        <div className="flex items-center justify-between mb-2 px-1 flex-wrap gap-2" style={{ rowGap: 8 }}>
          <div className="flex gap-0.5 bg-[var(--color-bg3)] p-0.5 rounded-lg border border-[rgba(0,0,0,0.06)]">
            <button
              type="button"
              onClick={() => setSendAs("agent")}
              className="px-2 py-0.5 rounded-md text-[10px] font-semibold transition-all duration-150 border-none cursor-pointer"
              style={{ background: sendAs === "agent" ? "#1f7a3a" : "transparent", color: sendAs === "agent" ? "#fff" : "var(--color-text3)" }}
            >
              Agent
            </button>
            <button
              type="button"
              onClick={() => setSendAs("lead")}
              className="px-2 py-0.5 rounded-md text-[10px] font-semibold transition-all duration-150 border-none cursor-pointer"
              style={{ background: sendAs === "lead" ? "#10b981" : "transparent", color: sendAs === "lead" ? "#fff" : "var(--color-text3)" }}
            >
              Client
            </button>
          </div>
          <span className="text-[10px] font-medium" style={{ color: "var(--color-text3)" }}>
            {sendAs === "agent" ? "Sending as Agent" : `Simulating reply from ${lead.fullName.split(" ")[0]}`}
          </span>
        </div>

        {!agentOn && sendAs === "agent" && (
          <div className="flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 mb-2 text-[11.5px] border border-dashed w-full" style={{ background: "rgba(255,107,107,0.05)", borderColor: "rgba(255,107,107,0.2)", color: "#ff6b6b" }}>
            <IconAlertCircle size={14} />
            Agent paused - you are replying manually
          </div>
        )}

        {channel === "whatsapp" && needsWaTemplate && sendAs === "agent" && !showTemplates && (
          <div className="flex items-start gap-2 rounded-[8px] px-3 py-2 mb-2 text-[11.5px] border w-full" style={{ background: "rgba(34,201,122,0.06)", borderColor: "rgba(34,201,122,0.25)", color: "var(--color-text2)" }}>
            <IconBrandWhatsapp size={15} className="mt-0.5 flex-shrink-0" style={{ color: "#22c97a" }} />
            <div className="flex-1 min-w-0">
              <div className="font-semibold" style={{ color: "var(--color-text)" }}>Template required</div>
              <div className="mt-0.5">{whatsappSessionHint(true)}</div>
            </div>
            <button
              type="button"
              onClick={openTemplatePicker}
              disabled={isLocked || sending || sendingTemplate}
              className="flex-shrink-0 px-2.5 py-1 rounded-md text-[11px] font-semibold border-none cursor-pointer"
              style={{ background: "#22c97a", color: "#fff" }}
            >
              Choose template
            </button>
          </div>
        )}

        {channel === "email" ? (
          <>
            {isReplying ? (
              <div className="rounded-[8px] overflow-hidden flex flex-col border shadow-sm mb-1" style={{ borderColor: "rgba(0,0,0,0.1)", background: "var(--color-bg)" }}>
              {/* To Field */}
              <div className="px-3 py-2 border-b flex items-center text-[12px]" style={{ borderColor: "rgba(0,0,0,0.06)" }}>
                <span className="w-8 font-medium" style={{ color: "var(--color-text3)" }}>To</span>
                <span className="px-2 py-0.5 rounded-md text-[11.5px] border" style={{ background: "var(--color-bg3)", borderColor: "rgba(0,0,0,0.06)", color: "var(--color-text)" }}>
                  {sendAs === "agent" ? `${lead.fullName} <${lead.email || "No email"}>` : `Agent`}
                </span>
              </div>
              
              {/* Subject Field */}
              {sendAs === "agent" && (
                <div className="px-3 py-2 border-b" style={{ borderColor: "rgba(0,0,0,0.06)" }}>
                  <input
                    value={emailSubject}
                    onChange={(e) => setEmailSubject(e.target.value)}
                    placeholder="Subject"
                    className="w-full text-[12px] outline-none font-medium bg-transparent"
                    style={{ color: "var(--color-text)" }}
                  />
                </div>
              )}
              
              {/* Body Textarea */}
              <div className="p-3">
                <textarea
                  ref={textareaRef}
                  value={replyText}
                  onChange={(e) => {
                    const val = e.target.value;
                    setReplyText(val);
                    e.target.style.height = "auto";
                    e.target.style.height = `${e.target.scrollHeight}px`;
                    if (!isCurrentlyTyping.current && val.trim().length > 0) {
                      isCurrentlyTyping.current = true;
                      sendTypingStatus(true);
                    }
                    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
                    typingTimeoutRef.current = setTimeout(() => {
                      isCurrentlyTyping.current = false;
                      sendTypingStatus(false);
                    }, 1500);
                  }}
                  disabled={isLocked}
                  placeholder={isLocked ? "Plan limit exceeded. Upgrade to send more emails." : (sendAs === "lead" ? "Simulate client reply..." : "Write your email here...")}
                  className={`w-full text-[12.5px] outline-none resize-none bg-transparent font-[family-name:var(--font-sans)] ${isLocked ? 'cursor-not-allowed opacity-50' : ''}`}
                  style={{ minHeight: 160, color: isLocked ? "var(--color-red)" : "var(--color-text)" }}
                />
              </div>
              
              {/* Toolbar */}
              <div className="px-3 py-2.5 flex items-center justify-between border-t" style={{ borderColor: "rgba(0,0,0,0.06)", background: "var(--color-bg2)" }}>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      sendReply();
                      setIsReplying(false);
                    }}
                    disabled={sending || isLocked}
                    className={`px-5 py-1.5 rounded-full text-[12px] font-bold text-white transition-all flex items-center gap-1.5 ${isLocked ? 'opacity-50 cursor-not-allowed' : 'hover:brightness-110'}`}
                    style={{ background: isLocked ? "var(--color-red)" : "#0b57d0", cursor: (sending || isLocked) ? "wait" : "pointer", border: "none" }}
                  >
                    Send
                  </button>
                  <button
                    onClick={() => setIsReplying(false)}
                    className="px-3 py-1.5 text-[12px] font-medium border-none cursor-pointer transition-colors hover:text-gray-900"
                    style={{ background: "transparent", color: "var(--color-text3)" }}
                  >
                    Cancel
                  </button>
                </div>
              <div className="flex gap-2.5">
                <button type="button" onClick={() => showToast("Rich text formatting coming soon")} className="p-1 hover:bg-[var(--color-bg3)] rounded transition-colors bg-transparent border-none cursor-pointer" style={{ color: "var(--color-text3)" }} title="Formatting options">
                  <span className="font-serif font-bold text-[14px]">A</span>
                </button>
                <button type="button" onClick={() => fileInputRef.current?.click()} className="p-1 hover:bg-[var(--color-bg3)] rounded transition-colors bg-transparent border-none" style={{ color: "var(--color-text3)", cursor: uploading ? "wait" : "pointer" }} title="Attach files" disabled={uploading}>
                  <IconPaperclip size={16} />
                </button>
                <button type="button" onClick={() => fileInputRef.current?.click()} className="p-1 hover:bg-[var(--color-bg3)] rounded transition-colors bg-transparent border-none" style={{ color: "var(--color-text3)", cursor: uploading ? "wait" : "pointer" }} title="Insert photo" disabled={uploading}>
                  <IconPhoto size={16} />
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="mb-1">
            <button
              onClick={() => setIsReplying(true)}
              className="w-full text-left px-4 py-3 rounded-[8px] border text-[13px] transition-colors cursor-pointer hover:bg-black/5"
              style={{ background: "var(--color-bg)", borderColor: "rgba(0,0,0,0.1)", color: "var(--color-text3)" }}
            >
              Reply to {lead.fullName.split(" ")[0]}...
            </button>
          </div>
        )}
        </>
      ) : (
        <div className="flex gap-2 items-end mb-1">
            <textarea
              ref={textareaRef}
              value={replyText}
              onChange={(e) => {
                const val = e.target.value;
                setReplyText(val);
                e.target.style.height = "auto";
                e.target.style.height = `${e.target.scrollHeight}px`;
                if (!isCurrentlyTyping.current && val.trim().length > 0) {
                  isCurrentlyTyping.current = true;
                  sendTypingStatus(true);
                }
                if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
                typingTimeoutRef.current = setTimeout(() => {
                  isCurrentlyTyping.current = false;
                  sendTypingStatus(false);
                }, 1500);
              }}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendReply(); } }}
              disabled={isLocked || (channel === "whatsapp" && needsWaTemplate && sendAs === "agent")}
              placeholder={
                isLocked
                  ? "Plan limit exceeded. Upgrade to send more messages."
                  : channel === "whatsapp" && needsWaTemplate && sendAs === "agent"
                    ? "Choose a template until the lead replies…"
                    : (sendAs === "lead" ? `Reply as ${lead.fullName.split(" ")[0]}...` : "Type a message...")
              }
              rows={1}
              className={`flex-1 rounded-[8px] px-3 py-2 text-[12px] outline-none resize-none border transition-colors duration-150 font-[family-name:var(--font-sans)] ${isLocked || (channel === "whatsapp" && needsWaTemplate && sendAs === "agent") ? 'cursor-not-allowed opacity-50' : ''}`}
              style={{ background: "var(--color-bg3)", borderColor: isLocked ? "rgba(239,68,68,0.3)" : "var(--color-bg4)", color: isLocked ? "var(--color-red)" : "var(--color-text)", minHeight: 34, maxHeight: 100 }}
            />
            {channel === "whatsapp" && (
              <>
                <button
                  type="button"
                  onClick={() => (showTemplates ? setShowTemplates(false) : openTemplatePicker())}
                  disabled={sending || sendingTemplate || isLocked || sendAs !== "agent"}
                  className="w-[34px] h-[34px] rounded-[8px] flex items-center justify-center flex-shrink-0 transition-colors border"
                  style={{
                    borderColor: showTemplates || needsWaTemplate ? "rgba(34,201,122,0.45)" : "var(--color-bg4)",
                    background: showTemplates || needsWaTemplate ? "rgba(34,201,122,0.12)" : "var(--color-bg3)",
                    color: showTemplates || needsWaTemplate ? "#22c97a" : "var(--color-text3)",
                    cursor: (sending || sendingTemplate || isLocked || sendAs !== "agent") ? "not-allowed" : "pointer",
                  }}
                  title={needsWaTemplate ? "Required: send approved Meta template" : "Send approved WhatsApp template"}
                >
                  <IconTemplate size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading || sending}
                  className="w-[34px] h-[34px] rounded-[8px] flex items-center justify-center flex-shrink-0 transition-colors border"
                  style={{ borderColor: "var(--color-bg4)", background: "var(--color-bg3)", color: "var(--color-text3)", cursor: (uploading || sending) ? "wait" : "pointer" }}
                  title="Upload image"
                >
                  {uploading ? <IconLoader2 size={15} className="animate-spin" /> : <IconPaperclip size={15} />}
                </button>
              </>
            )}
            <button
              onClick={() => {
                if (channel === "whatsapp" && needsWaTemplate && sendAs === "agent") {
                  void openTemplatePicker();
                  return;
                }
                sendReply();
              }}
              disabled={sending || uploading || isLocked}
              className={`w-[34px] h-[34px] rounded-[8px] flex items-center justify-center flex-shrink-0 transition-colors border-none ${isLocked ? 'opacity-50 cursor-not-allowed' : ''}`}
              style={{ background: (sending || uploading || isLocked) ? "var(--color-bg4)" : (sendAs === "lead" ? "#10b981" : needsWaTemplate && sendAs === "agent" ? "#22c97a" : "#1f7a3a"), color: isLocked ? "var(--color-text4)" : "#fff", cursor: (sending || uploading || isLocked) ? (isLocked ? "not-allowed" : "wait") : "pointer" }}
              title={needsWaTemplate && sendAs === "agent" ? "Choose a template" : "Send"}
            >
              {needsWaTemplate && sendAs === "agent" ? <IconTemplate size={14} /> : <IconSend size={14} />}
            </button>
          </div>
        )}
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleImageUpload}
          accept="image/*,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          className="hidden"
        />
        <div className="flex items-center gap-1 mt-1 text-[10.5px]" style={{ color: "var(--color-text3)" }}>
          <hint.icon size={13} style={{ color: hint.color }} />
          {channel === "whatsapp" && sendAs === "agent" ? whatsappSessionHint(needsWaTemplate) : hint.label}
        </div>
      </div>
    </div>

    {channel === "whatsapp" && showTemplates && (
      <div
        className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-4"
        style={{ background: "rgba(0,0,0,0.62)" }}
        onClick={closeTemplatePopup}
        role="presentation"
      >
        <div
          className="w-full max-w-[420px] rounded-2xl border shadow-2xl flex flex-col overflow-hidden"
          style={{
            background: "var(--color-bg2)",
            borderColor: "var(--color-bg4)",
            color: "var(--color-text)",
            maxHeight: "min(84vh, 640px)",
            height: waTemplatesLoading || waTemplatesError || waTemplates.length === 0 ? "auto" : "min(84vh, 640px)",
          }}
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
          aria-label="Send WhatsApp template"
        >
          <div className="flex items-center justify-between px-4 py-3 border-b shrink-0" style={{ borderColor: "var(--color-bg4)", background: "var(--color-bg3)" }}>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[13px] font-semibold" style={{ color: "var(--color-text)" }}>
                <IconTemplate size={15} style={{ color: "var(--color-whatsapp)" }} />
                WhatsApp template
              </div>
              <div className="text-[11px] mt-0.5 truncate" style={{ color: "var(--color-text3)" }}>
                To {lead.fullName}{lead.phone ? ` · ${lead.phone}` : ""}
              </div>
            </div>
            <button
              type="button"
              onClick={closeTemplatePopup}
              className="p-1.5 rounded-md border-none bg-transparent cursor-pointer"
              style={{ color: "var(--color-text3)" }}
              aria-label="Close"
            >
              <IconX size={16} />
            </button>
          </div>

          <div className="px-4 py-2 text-[11px] border-b shrink-0" style={{ borderColor: "var(--color-bg4)", color: "var(--color-text3)", background: "var(--color-whatsapp-bg)" }}>
            Templates are required until the lead replies (and again after Meta&apos;s 24h window). Then you can chat normally.
          </div>

          <div className="flex-1 overflow-y-auto overscroll-contain p-3 flex flex-col gap-2 min-h-0">
            {waTemplatesLoading && (
              <div className="flex items-center gap-2 text-[12px] px-1 py-5 justify-center" style={{ color: "var(--color-text3)" }}>
                <IconLoader2 size={15} className="animate-spin" /> Loading Meta templates…
              </div>
            )}
            {!waTemplatesLoading && waTemplatesError && (
              <div
                className="rounded-xl px-3 py-3 text-[12px] text-center"
                style={{
                  color: "var(--color-red)",
                  background: "var(--color-red-bg)",
                  border: "1px solid rgba(239,68,68,0.25)",
                }}
              >
                {waTemplatesError}
              </div>
            )}
            {!waTemplatesLoading && waTemplates.map((t) => {
              const approved = t.status === "APPROVED";
              const picked = selectedTemplate === t.name;
              return (
                <button
                  key={t.id}
                  type="button"
                  disabled={!approved || sendingTemplate}
                  onClick={() => pickTemplate(t)}
                  className="text-left p-3 rounded-xl border transition-colors disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer shrink-0"
                  style={{
                    background: picked ? "var(--color-whatsapp-bg)" : "var(--color-bg3)",
                    borderColor: picked ? "rgba(34,201,122,0.5)" : "var(--color-bg4)",
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold truncate" style={{ color: "var(--color-text)" }}>{t.name}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[10px] px-1.5 py-0.5 rounded" style={{ background: "var(--color-bg2)", color: "var(--color-text3)" }}>{t.language}</span>
                      <span
                        className="text-[10px] font-semibold px-1.5 py-0.5 rounded"
                        style={{
                          background: approved ? "var(--color-green-bg)" : "var(--color-amber-bg)",
                          color: approved ? "var(--color-green)" : "var(--color-amber)",
                        }}
                      >
                        {t.status}
                      </span>
                    </div>
                  </div>
                  {t.bodyText && (
                    <p className="text-[11.5px] m-0 mt-1.5 line-clamp-2 whitespace-pre-wrap" style={{ color: "var(--color-text3)" }}>{t.bodyText}</p>
                  )}
                </button>
              );
            })}

            {activeWaTemplate && (
              <div className="mt-1 flex flex-col gap-2 shrink-0">
                {activeWaTemplate.paramCount > 0 && (
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[11.5px] font-semibold" style={{ color: "var(--color-text2)" }}>Template variables</span>
                    {Array.from({ length: activeWaTemplate.paramCount }, (_, idx) => (
                      <input
                        key={idx}
                        value={templateParams[idx] ?? ""}
                        onChange={(e) => {
                          const next = [...templateParams];
                          next[idx] = e.target.value;
                          setTemplateParams(next);
                        }}
                        placeholder={`{{${idx + 1}}}`}
                        className="form-input form-input--compact"
                      />
                    ))}
                  </div>
                )}
                {activeWaTemplate.bodyText && (
                  <div
                    className="rounded-lg px-3 py-2.5 text-[12px] whitespace-pre-wrap overflow-y-auto"
                    style={{
                      background: "var(--color-bg)",
                      color: "var(--color-text2)",
                      border: "1px solid var(--color-bg4)",
                      maxHeight: 140,
                    }}
                  >
                    {fillTemplatePreview(activeWaTemplate.bodyText, templateParams)}
                  </div>
                )}
              </div>
            )}
          </div>

          <div
            className="px-4 py-2.5 flex gap-2 border-t shrink-0"
            style={{ borderColor: "var(--color-bg4)", background: "var(--color-bg3)" }}
          >
            <button
              type="button"
              onClick={closeTemplatePopup}
              className="flex-1 py-2 rounded-xl text-[12px] font-medium border cursor-pointer"
              style={{ background: "var(--color-bg2)", borderColor: "var(--color-bg4)", color: "var(--color-text2)" }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={sendSelectedTemplate}
              disabled={sendingTemplate || isLocked || !activeWaTemplate}
              className="flex-[1.4] py-2 rounded-xl text-[12px] font-semibold border-none cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
              style={{
                background: sendingTemplate || isLocked || !activeWaTemplate ? "var(--color-bg4)" : "var(--color-whatsapp)",
                color: sendingTemplate || isLocked || !activeWaTemplate ? "var(--color-text3)" : "#fff",
              }}
            >
              {sendingTemplate ? <IconLoader2 size={14} className="animate-spin" /> : <IconSend size={14} />}
              {sendingTemplate ? "Sending…" : activeWaTemplate ? "Send template" : "Pick a template"}
            </button>
          </div>
        </div>
      </div>
    )}
    </>
  );
}
