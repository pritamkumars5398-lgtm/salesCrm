"use client";
import { useEffect, useMemo, useState } from "react";
import { IconLoader2, IconSend, IconTemplate, IconX } from "@tabler/icons-react";
import { crmFetch } from "@/lib/api/client";
import { deliverWhatsAppMessage } from "@/lib/api/whatsapp-client";
import type { Lead } from "@/store/types";
import { useAppStore } from "@/store/useAppStore";

interface WaTemplate {
  id: string;
  name: string;
  status: string;
  language: string;
  category: string;
  bodyText?: string;
  paramCount: number;
}

function fillTemplatePreview(body: string, params: string[]) {
  return body.replace(/\{\{(\d+)\}\}/g, (_, n) => {
    const idx = Number(n) - 1;
    return params[idx]?.trim() || `{{${n}}}`;
  });
}

function paramsForLead(lead: Lead, workspaceName: string, paramCount: number, overrides: string[]) {
  return Array.from({ length: paramCount }, (_, i) => {
    const override = overrides[i]?.trim();
    if (override) return override;
    if (i === 0) return lead.fullName?.split(" ")[0] || lead.company || "";
    if (i === 1) return lead.company || workspaceName || "";
    return "";
  });
}

interface Props {
  agentId: string;
  leads: Lead[];
  onClose: () => void;
  onDone: (result: { done: number; failed: number }) => void;
}

export default function BulkWhatsAppTemplateModal({ agentId, leads, onClose, onDone }: Props) {
  const { showToast, activeAgent, appendMessage, updateMessageMeta, setConversations } = useAppStore();
  const [templates, setTemplates] = useState<WaTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState("");
  const [overrides, setOverrides] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState<{ done: number; failed: number; current: string } | null>(null);

  const active = useMemo(
    () => templates.find((t) => t.name === selected) ?? null,
    [templates, selected],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError("");
      try {
        const res = await crmFetch(`/api/whatsapp/templates?agentId=${agentId}`);
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        const list = Array.isArray(data.templates) ? (data.templates as WaTemplate[]) : [];
        setTemplates(list);
        if (data.error) setError(String(data.error));
        else if (!list.length) setError("No Meta templates found. Add an approved template in Meta Business Manager.");
      } catch {
        if (!cancelled) {
          setError("Couldn't load templates.");
          setTemplates([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [agentId]);

  function pick(t: WaTemplate) {
    if (t.status !== "APPROVED" || sending) return;
    if (selected === t.name) {
      setSelected("");
      setOverrides([]);
      return;
    }
    setSelected(t.name);
    setOverrides(Array.from({ length: t.paramCount }, () => ""));
  }

  async function sendBulk() {
    if (!active || sending || !leads.length) return;
    setSending(true);
    let done = 0;
    let failed = 0;
    const workspaceName = activeAgent?.name || "our team";

    for (const lead of leads) {
      setProgress({ done, failed, current: lead.fullName });
      if (!lead.phone) {
        failed++;
        continue;
      }
      const params = paramsForLead(lead, workspaceName, active.paramCount, overrides);
      if (params.some((p) => !String(p).trim())) {
        failed++;
        continue;
      }
      const preview = fillTemplatePreview(active.bodyText || active.name, params);
      const content = preview || `[Template: ${active.name}]`;

      try {
        appendMessage(lead._id, "whatsapp", {
          role: "agent",
          content,
          timestamp: new Date().toISOString(),
          meta: { templateName: active.name, deliveryStatus: "sending" },
        });

        const res = await crmFetch("/api/conversations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            leadId: lead._id,
            agentId,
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
        }

        // Quiet per-lead toasts during bulk — we show one summary at the end.
        const quietToast = () => {};
        await deliverWhatsAppMessage({
          agentId,
          leadId: lead._id,
          phone: lead.phone,
          email: lead.email,
          leadName: lead.fullName,
          text: content,
          messageIndex: savedIndex,
          templateName: active.name,
          templateLanguage: active.language,
          templateParams: params,
          updateMessageMeta,
          setConversations,
          showToast: quietToast as typeof showToast,
        });
        done++;
      } catch {
        failed++;
      }
      setProgress({ done, failed, current: lead.fullName });
      await new Promise((r) => setTimeout(r, 350));
    }

    setSending(false);
    setProgress(null);
    showToast(
      `${done} template${done === 1 ? "" : "s"} sent${failed ? `, ${failed} failed` : ""}`,
      failed && !done ? "error" : "success",
    );
    onDone({ done, failed });
  }

  const sampleLead = leads[0];
  const previewParams = active && sampleLead
    ? paramsForLead(sampleLead, activeAgent?.name || "our team", active.paramCount, overrides)
    : [];

  return (
    <div
      className="fixed inset-0 z-[500] flex items-center justify-center p-4"
      style={{ background: "rgba(18,32,22,0.45)", backdropFilter: "blur(2px)" }}
      onClick={() => { if (!sending) onClose(); }}
    >
      <div
        className="w-full max-w-[440px] rounded-2xl border shadow-2xl flex flex-col overflow-hidden"
        style={{
          background: "var(--color-bg2)",
          borderColor: "var(--color-bg4)",
          maxHeight: "min(84vh, 680px)",
        }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Select WhatsApp template"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b shrink-0" style={{ borderColor: "var(--color-bg4)", background: "var(--color-bg3)" }}>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[13px] font-semibold" style={{ color: "var(--color-text)" }}>
              <IconTemplate size={15} style={{ color: "var(--color-whatsapp)" }} />
              Select template
            </div>
            <div className="text-[11px] mt-0.5" style={{ color: "var(--color-text3)" }}>
              Send to {leads.length} selected lead{leads.length === 1 ? "" : "s"}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={sending}
            className="p-1.5 rounded-md border-none bg-transparent cursor-pointer disabled:opacity-40"
            style={{ color: "var(--color-text3)" }}
            aria-label="Close"
          >
            <IconX size={16} />
          </button>
        </div>

        <div className="px-4 py-2 text-[11px] border-b shrink-0" style={{ borderColor: "var(--color-bg4)", color: "var(--color-text3)", background: "var(--color-whatsapp-bg)" }}>
          Meta requires an approved template for first-time outreach. Blank variables are filled per lead (name, company).
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain p-3 flex flex-col gap-2 min-h-0">
          {loading && (
            <div className="flex items-center gap-2 text-[12px] px-1 py-5 justify-center" style={{ color: "var(--color-text3)" }}>
              <IconLoader2 size={15} className="animate-spin" /> Loading Meta templates…
            </div>
          )}
          {!loading && error && (
            <div className="rounded-xl px-3 py-3 text-[12px] text-center" style={{ color: "var(--color-red)", background: "var(--color-red-bg)", border: "1px solid rgba(239,68,68,0.25)" }}>
              {error}
            </div>
          )}
          {!loading && templates.map((t) => {
            const approved = t.status === "APPROVED";
            const picked = selected === t.name;
            return (
              <button
                key={t.id}
                type="button"
                disabled={!approved || sending}
                onClick={() => pick(t)}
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

          {active && active.paramCount > 0 && (
            <div className="mt-1 flex flex-col gap-1.5 shrink-0">
              <span className="text-[11.5px] font-semibold" style={{ color: "var(--color-text2)" }}>
                Optional overrides (leave blank to auto-fill per lead)
              </span>
              {Array.from({ length: active.paramCount }, (_, idx) => (
                <input
                  key={idx}
                  value={overrides[idx] ?? ""}
                  disabled={sending}
                  onChange={(e) => {
                    const next = [...overrides];
                    next[idx] = e.target.value;
                    setOverrides(next);
                  }}
                  placeholder={idx === 0 ? "{{1}} · first name" : idx === 1 ? "{{2}} · company" : `{{${idx + 1}}}`}
                  className="form-input form-input--compact"
                />
              ))}
              {active.bodyText && sampleLead && (
                <div
                  className="rounded-lg px-3 py-2.5 text-[12px] whitespace-pre-wrap overflow-y-auto"
                  style={{ background: "var(--color-bg)", color: "var(--color-text2)", border: "1px solid var(--color-bg4)", maxHeight: 120 }}
                >
                  <div className="text-[10px] font-semibold mb-1" style={{ color: "var(--color-text3)" }}>
                    Preview · {sampleLead.fullName}
                  </div>
                  {fillTemplatePreview(active.bodyText, previewParams)}
                </div>
              )}
            </div>
          )}

          {progress && (
            <div className="rounded-xl px-3 py-2.5 text-[12px]" style={{ background: "var(--color-bg3)", border: "1px solid var(--color-bg4)" }}>
              Sending {Math.min(progress.done + progress.failed + 1, leads.length)} of {leads.length}
              {progress.current ? ` · ${progress.current}` : ""}
              <div className="h-1.5 rounded-full overflow-hidden mt-2" style={{ background: "var(--color-bg4)" }}>
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${((progress.done + progress.failed) / leads.length) * 100}%`,
                    background: "var(--color-whatsapp)",
                  }}
                />
              </div>
            </div>
          )}
        </div>

        <div className="px-4 py-2.5 flex gap-2 border-t shrink-0" style={{ borderColor: "var(--color-bg4)", background: "var(--color-bg3)" }}>
          <button
            type="button"
            onClick={onClose}
            disabled={sending}
            className="flex-1 py-2 rounded-xl text-[12px] font-medium border cursor-pointer disabled:opacity-50"
            style={{ background: "var(--color-bg2)", borderColor: "var(--color-bg4)", color: "var(--color-text2)" }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={sendBulk}
            disabled={sending || !active || loading}
            className="flex-[1.4] py-2 rounded-xl text-[12px] font-semibold border-none cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
            style={{
              background: sending || !active ? "var(--color-bg4)" : "var(--color-whatsapp)",
              color: sending || !active ? "var(--color-text3)" : "#fff",
            }}
          >
            {sending ? <IconLoader2 size={14} className="animate-spin" /> : <IconSend size={14} />}
            {sending ? "Sending…" : active ? `Send to ${leads.length}` : "Pick a template"}
          </button>
        </div>
      </div>
    </div>
  );
}
