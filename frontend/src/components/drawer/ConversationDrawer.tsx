"use client";
import { crmFetch } from "@/lib/api/client";
import { useEffect, useState, useRef } from "react";
import {
  IconX, IconRobot, IconBrandWhatsapp, IconMail, IconMessage, IconPhone, IconSend,
  IconAlertCircle, IconCalendarCheck, IconRefresh, IconPhoto, IconLoader2, IconPaperclip
} from "@tabler/icons-react";
import { useAppStore } from "@/store/useAppStore";
import type { Channel } from "@/store/types";
import Avatar from "@/components/ui/Avatar";
import WAConvo from "./WAConvo";
import { deliverWhatsAppMessage } from "@/lib/api/whatsapp-client";
import EmailConvo from "./EmailConvo";
import SMSConvo from "./SMSConvo";
import CallConvo from "./CallConvo";
import PracticeChatModal from "@/components/practice/PracticeChatModal";
import SoonBadge from "@/components/ui/SoonBadge";
import { isComingSoonChannel } from "@/lib/constants/coming-soon";
import { whatsappNeedsTemplate, whatsappSessionHint } from "@/lib/whatsapp-session";

const CHANNEL_TABS: { id: Channel; label: string; Icon: React.ElementType; color: string }[] = [
  { id: "whatsapp", label: "WhatsApp", Icon: IconBrandWhatsapp, color: "#22c97a" },
  { id: "email", label: "Email", Icon: IconMail, color: "#4dabf7" },
  { id: "sms", label: "SMS", Icon: IconMessage, color: "#cc99ff" },
  { id: "call", label: "Call", Icon: IconPhone, color: "#f5a623" },
];

const REPLY_HINTS: Record<Channel, { icon: React.ElementType; color: string; label: string }> = {
  whatsapp: { icon: IconBrandWhatsapp, color: "#22c97a", label: "Sending via WhatsApp" },
  email: { icon: IconMail, color: "#4dabf7", label: "Sending via Email" },
  sms: { icon: IconMessage, color: "#cc99ff", label: "Sending via SMS" },
  call: { icon: IconPhone, color: "#f5a623", label: "Voice call - send follow-up text" },
};

export default function ConversationDrawer() {
  const {
    drawer, closeDrawer, setDrawerChannel,
    conversations, setConversations, appendMessage, updateMessageMeta,
    updateLead, activeAgent, showToast,
  } = useAppStore();

  const { open, lead, channel } = drawer;
  const [agentOn, setAgentOn] = useState(true);
  const [windowWidth, setWindowWidth] = useState(typeof window !== "undefined" ? window.innerWidth : 1024);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // SMS is "coming soon": never leave the drawer on that tab.
  useEffect(() => {
    if (open && lead && isComingSoonChannel(channel)) setDrawerChannel(lead.phone ? "whatsapp" : "email");
  }, [open, lead, channel]); // eslint-disable-line react-hooks/exhaustive-deps

  const isMobile = windowWidth < 768;
  const [replyText, setReplyText] = useState("");
  const [emailSubject, setEmailSubject] = useState("");
  const [sending, setSending] = useState(false);
  const [marking, setMarking] = useState(false);
  const [sendAs, setSendAs] = useState<"agent" | "lead">("agent");
  const [syncing, setSyncing] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const [callsRefreshKey, setCallsRefreshKey] = useState(0);
  const [practicing, setPracticing] = useState(false);
  const [agentTyping, setAgentTyping] = useState(false);
  const [leadTyping, setLeadTyping] = useState(false);

  const isCurrentlyTyping = useRef(false);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const sendTypingStatus = async (isTyping: boolean) => {
    if (!lead || !activeAgent) return;
    try {
      await crmFetch("/api/conversations/typing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId: lead._id,
          role: sendAs,
          isTyping,
          by: "user",
        }),
      });
    } catch (err) {
      console.error("Failed to send typing status", err);
    }
  };

  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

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
      const res = await crmFetch("/api/upload", {
        method: "POST",
        body: formData,
      });
      if (!res.ok) throw new Error("Upload failed");
      const data = await res.json();

      // Auto-send the uploaded image URL directly as a message!
      await sendReply(data.url);
    } catch (err: any) {
      showToast("Failed to upload image. Please try again.", "error");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  useEffect(() => {
    if (!lead) return;
    setAgentOn(lead.agentEnabled);
    setSendAs("agent");
    setAgentTyping(false);
    setLeadTyping(false);
    isCurrentlyTyping.current = false;
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }
    setUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, [lead?._id, open]);

  // Real-time Server-Sent Events (SSE) connection
  useEffect(() => {
    if (!open || !lead) return;

    let cancelled = false;
    let emailSyncInFlight = false;
    const leadId = lead._id;

    const loadData = async () => {
      try {
        const [convoRes, leadRes] = await Promise.all([
          crmFetch(`/api/conversations?leadId=${leadId}`),
          crmFetch(`/api/leads/${leadId}`),
        ]);
        if (cancelled) return;
        if (convoRes.ok) setConversations(leadId, await convoRes.json());
        if (leadRes.ok) updateLead(leadId, await leadRes.json());
      } catch {
        // next tick will retry
      }
    };

    // Same IMAP pull as the refresh button - without toasts.
    const silentEmailSync = async () => {
      if (channel !== "email" || emailSyncInFlight || cancelled) return;
      emailSyncInFlight = true;
      try {
        const res = await crmFetch(`/api/conversations/sync?leadId=${leadId}`);
        const data = await res.json().catch(() => null);
        if (!cancelled && res.ok && data?.count > 0) {
          await loadData();
          setCallsRefreshKey((k) => k + 1);
        }
      } catch {
        // keep polling
      } finally {
        emailSyncInFlight = false;
      }
    };

    void loadData();
    void silentEmailSync();

    const eventSource = new EventSource(`/api/conversations/events?leadId=${leadId}`);

    eventSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === "message") {
          void loadData();
          setCallsRefreshKey((k) => k + 1);
        } else if (data.type === "typing") {
          if (data.by !== "user") {
            if (data.role === "agent") {
              setAgentTyping(data.isTyping);
            } else if (data.role === "lead") {
              setLeadTyping(data.isTyping);
            }
          }
        }
      } catch (err) {
        console.error("SSE parsing error:", err);
      }
    };

    eventSource.onerror = () => {
      console.warn("SSE connection lost. Retrying connection...");
    };

    const pollId = setInterval(() => {
      void loadData();
      void silentEmailSync();
    }, 5000);

    return () => {
      cancelled = true;
      eventSource.close();
      clearInterval(pollId);
    };
  }, [open, lead?._id, channel]);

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
      showToast(`✅ Meeting booked for ${lead.fullName}!`, "success");
    } catch {
      showToast("Failed to mark as booked", "error");
    } finally {
      setMarking(false);
    }
  }

  async function syncEmails() {
    if (!lead || syncing) return;
    setSyncing(true);
    showToast("Checking Gmail inbox for replies...");
    try {
      const res = await crmFetch(`/api/conversations/sync?leadId=${lead._id}`);
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error ?? "Failed to sync inbox", "error");
      } else {
        if (data.count > 0) {
          showToast(`Synced! Found ${data.count} new reply email(s).`, "success");

          // Fetch updated standard conversation document list
          const convoRes = await crmFetch(`/api/conversations?leadId=${lead._id}`);
          if (convoRes.ok) {
            const updatedConvos = await convoRes.json();
            setConversations(lead._id, updatedConvos);
          }

          // Fetch updated lead details to sync UI status badge
          const leadRes = await crmFetch(`/api/leads/${lead._id}`);
          if (leadRes.ok) {
            const updatedLead = await leadRes.json();
            updateLead(lead._id, updatedLead);
          }
        } else {
          showToast("Inbox checked. No new replies.");
        }
      }
    } catch {
      showToast("Inbox sync failed", "error");
    } finally {
      setSyncing(false);
    }
  }

  async function sendReply(customText?: string) {
    const textToSubmit = customText || replyText;
    if (!textToSubmit.trim() || !lead || !activeAgent || sending) return;
    const content = textToSubmit.trim();
    const role = sendAs;
    const subject = emailSubject.trim();

    if (channel === "whatsapp" && role === "agent") {
      const msgs = (conversations[lead._id] ?? []).find((c) => c.channel === "whatsapp")?.messages ?? [];
      if (whatsappNeedsTemplate(msgs)) {
        showToast(whatsappSessionHint(true), "error");
        return;
      }
    }

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }
    isCurrentlyTyping.current = false;
    sendTypingStatus(false);

    if (!customText) {
      setReplyText("");
    }
    if (channel === "email") {
      setEmailSubject("");
    }
    setSending(true);

    const savedContent = (channel === "email" && subject)
      ? `Subject: ${subject}\n\n${content}`
      : content;

    appendMessage(lead._id, channel, {
      role,
      content: savedContent,
      timestamp: new Date().toISOString(),
    });

    try {
      // Save to conversation history
      const res = await crmFetch("/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId: lead._id,
          agentId: activeAgent._id,
          channel,
          role,
          content: savedContent,
        }),
      });

      let savedIndex = -1;
      if (res.ok) {
        const savedConvo = await res.json().catch(() => null);
        savedIndex = Array.isArray(savedConvo?.messages) ? savedConvo.messages.length - 1 : -1;
        // Fetch updated conversations
        const convoRes = await crmFetch(`/api/conversations?leadId=${lead._id}`);
        if (convoRes.ok) {
          const updatedConvos = await convoRes.json();
          setConversations(lead._id, updatedConvos);
        }

        // Fetch updated lead info (e.g. status)
        const leadRes = await crmFetch(`/api/leads/${lead._id}`);
        if (leadRes.ok) {
          const updatedLead = await leadRes.json();
          updateLead(lead._id, updatedLead);
        }
      }

      // Actually send if email channel and lead has an email address, and role is agent
      if (role === "agent" && channel === "email") {
        if (!lead.email) {
          showToast("Lead has no email address", "error");
        } else {
          const finalSubject = subject || `Hi ${lead.fullName.split(" ")[0]}, a message for you`;
          const emailSendRes = await crmFetch("/api/email", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              agentId: activeAgent._id,
              to: lead.email,
              subject: finalSubject,
              body: content,
            }),
          });
          const data = await emailSendRes.json();
          if (!emailSendRes.ok) {
            showToast(data.error ?? "Email send failed", "error");
          } else {
            showToast(`Email sent to ${lead.email}`);
          }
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
            body: JSON.stringify({
              agentId: activeAgent._id,
              to: lead.phone,
              text: content,
            }),
          });
          const data = await smsSendRes.json();
          if (!smsSendRes.ok) {
            showToast(data.error ?? "SMS send failed", "error");
          } else {
            showToast(`SMS message sent to ${lead.phone}`);
          }
        }
      } else {
        showToast(role === "agent" ? "Message saved" : "Client message simulated");
      }
    } catch {
      showToast("Failed to send", "error");
    } finally {
      setSending(false);
    }
  }

  const convos = lead ? (conversations[lead._id] ?? []) : [];
  const currentConvo = convos.find((c) => c.channel === channel);
  const hint = REPLY_HINTS[channel];

  return (
    <div
      className="flex flex-col flex-shrink-0 border-l overflow-hidden smooth-surface"
      style={{
        width: open ? (isMobile ? "100%" : 480) : 0,
        minWidth: open ? (isMobile ? "100%" : 480) : 0,
        background: "var(--color-bg2)",
        borderColor: "rgba(0,0,0,0.1)",
        position: isMobile && open ? "fixed" : "relative",
        top: isMobile && open ? 0 : undefined,
        right: isMobile && open ? 0 : undefined,
        bottom: isMobile && open ? 0 : undefined,
        zIndex: isMobile && open ? 100 : undefined,
      }}
    >
      {open && lead && (
        <div data-open="fade" className="flex flex-col flex-1 min-h-0">
          {/* Topbar */}
          <div
            className="flex items-center gap-2 px-4 py-2 flex-shrink-0 border-b"
            style={{ borderColor: "rgba(0,0,0,0.1)" }}
          >
            <Avatar name={lead.fullName} size="md" />
            <div className="flex-1 min-w-0">
              <div className="text-[13.5px] font-semibold truncate">{lead.fullName}</div>
              <div className="text-[11px] truncate" style={{ color: "var(--color-text3)" }}>
                {lead.company}
              </div>
            </div>
            {lead.status === "replied" && (
              <button
                onClick={markAsBooked}
                disabled={marking}
                className="inline-flex items-center justify-center gap-1 rounded-md text-[10.5px] font-semibold text-white whitespace-nowrap transition-all duration-150 hover:brightness-105 flex-shrink-0"
                style={{ padding: "4px 8px", background: marking ? "#9ca3af" : "linear-gradient(135deg,#1f7a3a,#2f9b4a)", cursor: marking ? "wait" : "pointer" }}
              >
                <IconCalendarCheck size={11} />
                {marking ? "Booking..." : "Mark Booked"}
              </button>
            )}
            {channel === "email" && (
              <button
                onClick={syncEmails}
                disabled={syncing}
                title="Sync Gmail inbox for new replies"
                className="p-1 rounded-md transition-colors hover:bg-[var(--color-bg3)] flex items-center justify-center flex-shrink-0"
                style={{ color: "var(--color-text3)", cursor: syncing ? "wait" : "pointer" }}
              >
                <IconRefresh size={15} className={syncing ? "animate-spin" : ""} />
              </button>
            )}
            <button
              onClick={closeDrawer}
              className="p-1 rounded-md transition-colors"
              style={{ color: "var(--color-text3)" }}
            >
              <IconX size={15} />
            </button>
          </div>

          {/* Agent toggle */}
          <div
            className="flex items-center justify-between px-4 py-2 border-b flex-shrink-0"
            style={{ background: "var(--color-bg3)", borderColor: "rgba(0,0,0,0.1)" }}
          >
            <div className="flex items-center gap-1.5 text-[12px]">
              <IconRobot size={14} style={{ color: agentOn ? "#22c97a" : "#ff6b6b" }} />
              <span style={{ color: agentOn ? "#22c97a" : "#ff6b6b", fontWeight: 500 }}>
                {agentOn ? "Agent active" : "Agent paused"}
              </span>
              <span style={{ color: "var(--color-text3)", fontSize: 11.5 }}>
                {agentOn ? "- active" : "- manual"}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-mono" style={{ color: agentOn ? "#22c97a" : "#ff6b6b" }}>
                {agentOn ? "ON" : "OFF"}
              </span>
              <label className="relative w-9 h-5 shrink-0">
                <input
                  type="checkbox"
                  className="peer sr-only"
                  checked={agentOn}
                  onChange={(e) => toggleAgent(e.target.checked)}
                />
                <div className="absolute inset-0 bg-slate-300 rounded-full cursor-pointer transition-colors duration-300 ease-in-out border border-black/5 shadow-inner peer-checked:bg-emerald-500 peer-checked:border-transparent before:content-[''] before:absolute before:w-[14px] before:h-[14px] before:left-[2px] before:top-[3px] before:bg-bg2 before:rounded-full before:transition-transform before:duration-300 before:ease-in-out before:shadow-sm peer-checked:before:translate-x-[16px]" />
              </label>
            </div>
          </div>

          {/* Channel tabs */}
          <div
            className="flex flex-shrink-0 border-b"
            style={{ background: "var(--color-bg2)", borderColor: "rgba(0,0,0,0.1)" }}
          >
            {CHANNEL_TABS.map(({ id, label, Icon, color }) => {
              const needsPhone = id === "whatsapp" || id === "sms" || id === "call";
              const soon = isComingSoonChannel(id);
              const tabDisabled = soon || (id === "email" && !lead.email) || (needsPhone && !lead.phone);
              return (
                <button
                  key={id}
                  onClick={() => !tabDisabled && setDrawerChannel(id)}
                  title={soon ? `${label} is coming soon` : tabDisabled ? (id === "email" ? "No email address" : "No phone number") : undefined}
                  className="flex-1 py-2 text-[11.5px] font-medium flex items-center justify-center gap-1 border-b-2 transition-all duration-150"
                  style={{
                    color: tabDisabled ? "var(--color-text3)" : channel === id ? "var(--color-text)" : "var(--color-text3)",
                    borderBottomColor: !tabDisabled && channel === id ? "#1f7a3a" : "transparent",
                    background: !tabDisabled && channel === id ? "var(--color-bg3)" : "transparent",
                    opacity: soon ? 0.6 : tabDisabled ? 0.35 : 1,
                    cursor: soon ? "default" : tabDisabled ? "not-allowed" : "pointer",
                  }}
                >
                  <Icon size={14} style={{ color: !tabDisabled && channel === id ? color : undefined }} />
                  {label}
                  {soon && <SoonBadge />}
                </button>
              );
            })}
          </div>

          {/* Practice this channel with the AI - nothing is sent (calls have their own Practice button) */}
          {channel !== "call" && (
            <div className="flex items-center gap-2 border-b px-4 py-1.5 text-[11.5px]" style={{ borderColor: "var(--color-bg4)", color: "var(--color-text3)" }}>
              <span className="flex-1 truncate">Test how the AI handles this lead on {channel === "sms" ? "SMS" : channel === "email" ? "email" : "WhatsApp"} - nothing is sent.</span>
              <button
                onClick={() => setPracticing(true)}
                className="rounded-md border px-2.5 py-1 font-semibold"
                style={{ borderColor: "var(--color-bg4)", color: "var(--color-text2)" }}
              >
                Practice
              </button>
            </div>
          )}
          {practicing && channel !== "call" && (
            <PracticeChatModal
              leadId={lead._id}
              leadName={lead.fullName || lead.company || "Lead"}
              channel={channel}
              onClose={() => setPracticing(false)}
            />
          )}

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
                  deliverWhatsAppMessage({
                    agentId: activeAgent._id,
                    leadId: lead._id,
                    phone: lead.phone,
                    email: lead.email,
                    leadName: lead.fullName,
                    text: msg.content,
                    messageIndex: index,
                    updateMessageMeta,
                    setConversations,
                    showToast,
                  });
                }}
              />
            )}
            {channel === "email" && <EmailConvo messages={currentConvo?.messages ?? []} lead={lead} agentTyping={agentTyping} leadTyping={leadTyping} />}
            {channel === "sms" && <SMSConvo messages={currentConvo?.messages ?? []} lead={lead} agentTyping={agentTyping} leadTyping={leadTyping} />}
            {channel === "call" && <CallConvo lead={lead} refreshKey={callsRefreshKey} />}
          </div>

          {/* Reply box (calls are driven from the Call tab itself) */}
          {channel !== "call" && (
          <div
            className="flex-shrink-0 border-t p-2.5"
            style={{ borderColor: "rgba(0,0,0,0.1)", background: "var(--color-bg2)" }}
          >
            {/* Simulation role toggle */}
            <div className="flex items-center justify-between mb-2 px-1 flex-wrap gap-2" style={{ rowGap: 8 }}>
              <div className="flex gap-0.5 bg-[var(--color-bg3)] p-0.5 rounded-lg border border-[rgba(0,0,0,0.06)]">
                <button
                  type="button"
                  onClick={() => setSendAs("agent")}
                  className="px-2 py-0.5 rounded-md text-[10px] font-semibold transition-all duration-150"
                  style={{
                    background: sendAs === "agent" ? "#1f7a3a" : "transparent",
                    color: sendAs === "agent" ? "#fff" : "var(--color-text3)",
                  }}
                >
                  Agent
                </button>
                <button
                  type="button"
                  onClick={() => setSendAs("lead")}
                  className="px-2 py-0.5 rounded-md text-[10px] font-semibold transition-all duration-150"
                  style={{
                    background: sendAs === "lead" ? "#10b981" : "transparent",
                    color: sendAs === "lead" ? "#fff" : "var(--color-text3)",
                  }}
                >
                  Client
                </button>
              </div>
              <span className="text-[10px] font-medium" style={{ color: "var(--color-text3)" }}>
                {sendAs === "agent" ? "Sending as Agent" : `Simulating reply from ${lead.fullName.split(" ")[0]}`}
              </span>
            </div>

            {!agentOn && sendAs === "agent" && (
              <div
                className="flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 mb-2 text-[11.5px] border border-dashed w-full"
                style={{ background: "rgba(255,107,107,0.05)", borderColor: "rgba(255,107,107,0.2)", color: "#ff6b6b", marginTop: 4 }}
              >
                <IconAlertCircle size={14} />
                Agent paused - you are replying manually
              </div>
            )}
            {channel === "email" && sendAs === "agent" && (
              <input
                value={emailSubject}
                onChange={(e) => setEmailSubject(e.target.value)}
                placeholder="Subject line..."
                className="w-full rounded-[8px] px-3 py-1.5 text-[12px] outline-none border mb-2"
                style={{
                  background: "var(--color-bg3)",
                  borderColor: "rgba(0,0,0,0.1)",
                  color: "var(--color-text)",
                }}
              />
            )}
            <div className="flex gap-2 items-end">
              <textarea
                ref={textareaRef}
                value={replyText}
                onChange={(e) => {
                  const val = e.target.value;
                  setReplyText(val);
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
                placeholder={
                  sendAs === "lead"
                    ? `Reply as ${lead.fullName.split(" ")[0]}...`
                    : "Type a message..."
                }
                rows={1}
                className="flex-1 rounded-[8px] px-3 py-2 text-[12px] outline-none resize-none border transition-colors duration-150 font-[family-name:var(--font-sans)]"
                style={{
                  background: "var(--color-bg3)",
                  borderColor: "rgba(0,0,0,0.1)",
                  color: "var(--color-text)",
                  minHeight: 34,
                  maxHeight: 100,
                }}
              />
              {channel === "whatsapp" && (
                <>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploading || sending}
                    className="w-[34px] h-[34px] rounded-[8px] flex items-center justify-center flex-shrink-0 transition-colors border"
                    style={{
                      borderColor: "rgba(0,0,0,0.08)",
                      background: "var(--color-bg3)",
                      color: "var(--color-text3)",
                      cursor: (uploading || sending) ? "wait" : "pointer"
                    }}
                    title="Upload image"
                  >
                    {uploading ? (
                      <IconLoader2 size={15} className="animate-spin" />
                    ) : (
                      <IconPaperclip size={15} />
                    )}
                  </button>
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handleImageUpload}
                    accept="image/*,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    className="hidden"
                  />
                </>
              )}
              <button
                onClick={() => sendReply()}
                disabled={sending || uploading}
                className="w-[34px] h-[34px] rounded-[8px] flex items-center justify-center flex-shrink-0 transition-colors"
                style={{
                  background: (sending || uploading) ? "var(--color-bg4)" : (sendAs === "lead" ? "#10b981" : "#1f7a3a"),
                  color: "#fff",
                  cursor: (sending || uploading) ? "wait" : "pointer"
                }}
              >
                <IconSend size={14} />
              </button>
            </div>
            <div className="flex items-center gap-1 mt-1 text-[10.5px]" style={{ color: "var(--color-text3)" }}>
              <hint.icon size={13} style={{ color: hint.color }} />
              {hint.label}
            </div>
          </div>
          )}
        </div>
      )}
    </div>
  );
}
