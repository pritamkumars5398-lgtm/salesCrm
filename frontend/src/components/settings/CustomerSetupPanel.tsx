"use client";
import { crmFetch } from "@/lib/api/client";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { IconCheck, IconSend, IconSettings, IconX } from "@tabler/icons-react";
import { ADMIN_SETUP_SECTIONS } from "@/lib/constants/admin-settings";
import IntegrationsPanel from "@/components/settings/IntegrationsPanel";
import ElevenLabsSetupPanel from "@/components/settings/ElevenLabsSetupPanel";
import ElevenLabsVoiceStudio, { type ElevenLabsVoiceStudioHandle } from "@/components/settings/ElevenLabsVoiceStudio";
import VoicePicker, { type VoiceOption as LibraryVoiceOption } from "@/components/settings/VoicePicker";
import { useAppStore } from "@/store/useAppStore";
import { GEMINI_VOICES } from "@/lib/constants/gemini-voices";

interface Customer {
  id: string;
  name: string;
  email: string;
  agents: { id: string; name: string }[];
}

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

const MASK = "••••••••";

function webhookUrlFor(key: string, agentId: string, publicAppUrl: string): string {
  const base = (publicAppUrl || "").replace(/\/$/, "");
  if (!base || !agentId) return "";
  if (key === "waWebhookUrl") return `${base}/api/webhooks/whatsapp?agentId=${agentId}`;
  if (key === "smsWebhookUrl") return `${base}/api/webhooks/sms?agentId=${agentId}`;
  return "";
}

/** Map a provider health card to its setup section key in ADMIN_SETUP_SECTIONS. */
function sectionForCard(item: { key: string; settingsTab: string }): string {
  if (item.key === "plivo") return "calls";
  if (ADMIN_SETUP_SECTIONS.some((s) => s.key === item.settingsTab)) return item.settingsTab;
  if (ADMIN_SETUP_SECTIONS.some((s) => s.key === item.key)) return item.key;
  return ADMIN_SETUP_SECTIONS[0].key;
}

/**
 * Superadmin only: pick a customer and one of their workspaces, then set up its
 * AI brain, channels and lead sources. Keys are saved on the server; the customer
 * only ever sees "Configured · Active" on their Channels page.
 */
export default function CustomerSetupPanel({ customers, fixedCustomerId, initialAgentId, embedded }: {
  customers: Customer[];
  /** open on this customer and hide the customer picker (the admin client page) */
  fixedCustomerId?: string;
  initialAgentId?: string;
  /** inside the admin client page: no heading, no pickers - the page chooses the workspace */
  embedded?: boolean;
}) {
  const showToast = useAppStore((s) => s.showToast);
  const withWorkspaces = useMemo(() => customers.filter((c) => c.agents.length > 0), [customers]);
  const [customerId, setCustomerId] = useState(fixedCustomerId ?? "");
  const [agentId, setAgentId] = useState("");
  const [openSection, setOpenSection] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const closeTimerRef = useRef<number | null>(null);
  const [stored, setStored] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [applyToAll, setApplyToAll] = useState(false);
  const [healthKey, setHealthKey] = useState(0);
  const [voiceStudioKey, setVoiceStudioKey] = useState(0);
  const voiceStudioRef = useRef<ElevenLabsVoiceStudioHandle | null>(null);
  const [testTo, setTestTo] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [waTemplates, setWaTemplates] = useState<WaTemplate[]>([]);
  const [waTemplatesLoading, setWaTemplatesLoading] = useState(false);
  const [waTemplatesError, setWaTemplatesError] = useState("");
  const [selectedTemplate, setSelectedTemplate] = useState("");
  const [templateParams, setTemplateParams] = useState<string[]>([]);

  const customer = withWorkspaces.find((c) => c.id === customerId);
  const current = openSection ? ADMIN_SETUP_SECTIONS.find((s) => s.key === openSection) ?? null : null;

  function openDrawer(sectionKey: string) {
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setDraft({});
    setTestResult(null);
    setOpenSection(sectionKey);
    requestAnimationFrame(() => requestAnimationFrame(() => setDrawerOpen(true)));
  }

  function closeDrawer() {
    setDrawerOpen(false);
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      setOpenSection(null);
      closeTimerRef.current = null;
    }, 250);
  }

  useEffect(() => {
    setAgentId(customer?.agents.find((a) => a.id === initialAgentId)?.id ?? customer?.agents[0]?.id ?? "");
  }, [initialAgentId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setAgentId(customer?.agents.find((a) => a.id === initialAgentId)?.id ?? customer?.agents[0]?.id ?? "");
    setApplyToAll(false);
  }, [customerId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setStored({});
    setDraft({});
    setDrawerOpen(false);
    setOpenSection(null);
    if (!agentId) return;
    setLoading(true);
    crmFetch(`/api/settings?agentId=${agentId}`)
      .then((r) => r.json())
      .then((s) => setStored(s && typeof s === "object" && !s.error ? s : {}))
      .catch(() => showToast("Couldn't load this workspace's settings", "error"))
      .finally(() => setLoading(false));
  }, [agentId, showToast]);

  useEffect(() => {
    if (!openSection) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeDrawer(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openSection]);

  useEffect(() => {
    if (openSection !== "whatsapp" || !agentId) return;
    setWaTemplatesLoading(true);
    setWaTemplatesError("");
    crmFetch(`/api/whatsapp/templates?agentId=${agentId}`)
      .then((r) => r.json())
      .then((d) => {
        setWaTemplates(Array.isArray(d.templates) ? d.templates : []);
        if (d.error) setWaTemplatesError(d.error);
      })
      .catch(() => setWaTemplatesError("Couldn't load templates."))
      .finally(() => setWaTemplatesLoading(false));
  }, [openSection, agentId, healthKey]);

  useEffect(() => () => {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
  }, []);

  async function save() {
    if (!current) return;
    const patch: Record<string, string> = {};
    for (const f of current.fields) {
      if (!(f.key in draft)) continue;
      if (f.type === "password" && !draft[f.key]) continue; // empty = keep the saved key
      patch[f.key] = draft[f.key];
    }
    const studioDirty = isElevenLabsVoice && Boolean(voiceStudioRef.current?.isDirty);
    if (!Object.keys(patch).length && !studioDirty) {
      showToast("Nothing changed");
      return;
    }
    const targets = applyToAll && customer ? customer.agents.map((a) => a.id) : [agentId];
    setSaving(true);
    try {
      if (Object.keys(patch).length) {
        for (const id of targets) {
          const res = await crmFetch("/api/settings", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ agentId: id, settings: patch }),
          });
          if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Save failed");
        }
      }
      if (studioDirty && voiceStudioRef.current) {
        const ok = await voiceStudioRef.current.save();
        if (!ok) return;
      }
      const fresh = await crmFetch(`/api/settings?agentId=${agentId}`).then((r) => r.json());
      setStored(fresh);
      setDraft({});
      setHealthKey((k) => k + 1);
      setVoiceStudioKey((k) => k + 1);
      closeDrawer();
      showToast(`${current.title} saved${targets.length > 1 ? ` for ${targets.length} workspaces` : ""}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Save failed", "error");
    } finally {
      setSaving(false);
    }
  }

  const testChannel =
    openSection === "whatsapp" ? "whatsapp"
      : openSection === "sms" ? "sms"
        : openSection === "email" ? "email"
          : openSection === "calls" || openSection === "voice" ? "voice"
            : null;
  const activeVoiceProvider = draft.voiceProvider ?? stored.voiceProvider ?? "ElevenLabs";
  const isElevenLabsVoice = openSection === "voice" && activeVoiceProvider !== "Google Gemini" && activeVoiceProvider !== "Gemini";

  const activeTemplate = waTemplates.find((t) => t.name === selectedTemplate) ?? null;

  async function runChannelTest() {
    if (!testChannel) return;
    setTesting(true);
    setTestResult(null);
    try {
      const res = await crmFetch("/api/channels/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agentId,
          channel: testChannel,
          to: testChannel === "email" ? undefined : testTo,
          ...(testChannel === "whatsapp" && activeTemplate
            ? {
                templateName: activeTemplate.name,
                templateLanguage: activeTemplate.language,
                templateParams: Array.from({ length: activeTemplate.paramCount }, (_, idx) => templateParams[idx] ?? ""),
              }
            : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      const r = res.ok
        ? { ok: true, message: data.message || "Test sent." }
        : { ok: false, message: data.error || "Test failed." };
      setTestResult(r);
      showToast(r.message, r.ok ? "success" : "error");
    } catch {
      const r = { ok: false, message: "Couldn't reach the server." };
      setTestResult(r);
      showToast(r.message, "error");
    } finally {
      setTesting(false);
    }
  }

  const value = (key: string) => (key in draft ? draft[key] : stored[key] ?? "");

  return (
    <div className="flex flex-col gap-4">
      {!embedded && <div>
        <h3 className="text-[15px] font-bold text-text m-0 flex items-center gap-2"><IconSettings size={17} /> Set up a customer</h3>
        <p className="text-[12.5px] text-text3 m-0 mt-1">
          Pick a customer and workspace, then add their keys, providers and models. Customers never see these - only &ldquo;Configured · Active&rdquo; on their Channels page.
        </p>
      </div>}

      {!embedded && <div className="flex flex-wrap gap-3">
        {!fixedCustomerId && (
          <select className="form-input text-[13px] min-w-[240px]" value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
            <option value="">Choose a customer…</option>
            {withWorkspaces.map((c) => (
              <option key={c.id} value={c.id}>{c.name} · {c.email}</option>
            ))}
          </select>
        )}
        {customer && (
          <select className="form-input text-[13px] min-w-[200px]" value={agentId} onChange={(e) => setAgentId(e.target.value)}>
            {customer.agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        )}
      </div>}

      {agentId && (
        <>
          <IntegrationsPanel
            key={`${agentId}-${healthKey}`}
            endpoint={`/api/integrations/status?agentId=${agentId}`}
            title="Is it working?"
            subtitle="Live check of this workspace's keys with each provider - click any card to set up or update its keys."
            onSelectCard={(item) => openDrawer(sectionForCard(item))}
          />
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => openDrawer("llm-scraper")}
              className="text-[12px] text-text3 hover:text-text underline bg-transparent border-none cursor-pointer p-0"
            >
              Lead sources - AI search settings
            </button>
          </div>
        </>
      )}

      {agentId && current && typeof document !== "undefined" && createPortal(
        <div
          className={`fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[1px] transition-opacity duration-300 ease-out ${drawerOpen ? "opacity-100" : "opacity-0 pointer-events-none"}`}
          onClick={closeDrawer}
        >
          <aside
            className={`w-full max-w-xl h-full bg-bg2 border-l border-bg4 shadow-2xl flex flex-col transform transition-transform duration-[360ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${drawerOpen ? "translate-x-0" : "translate-x-full"}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 p-5 border-b border-bg4">
              <div>
                <h3 className="text-[15px] font-bold text-text m-0">{current.title}</h3>
                <p className="text-[12px] text-text3 m-0 mt-0.5">Configure keys and settings for this workspace.</p>
              </div>
              <button
                type="button"
                aria-label="Close setup"
                onClick={closeDrawer}
                className="p-1.5 rounded-lg bg-bg3 border border-bg4 text-text2 hover:text-text cursor-pointer"
              >
                <IconX size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {loading ? (
                <p className="text-[13px] text-text3 m-0">Loading…</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {current.fields.map((f) => {
                    const saved = stored[f.key] ?? "";
                    const isSecret = f.type === "password";
                    const webhookUrl = f.type === "webhook-url"
                      ? webhookUrlFor(f.key, agentId, stored.publicAppUrl || "")
                      : "";
                    return (
                      <div key={f.key} className={`flex flex-col gap-1 ${f.type === "textarea" || f.type === "voices" || f.type === "webhook-url" ? "md:col-span-2" : ""}`}>
                        <span className="text-[12px] font-semibold text-text2">{f.label}</span>
                        {f.type === "voices" ? (
                          <VoicesField
                            agentId={agentId}
                            provider={activeVoiceProvider}
                            raw={value(f.key)}
                            reloadKey={stored.voiceApiKey ?? ""}
                            defaultId={value("voiceId")}
                            onDefault={(id) => setDraft((d) => ({ ...d, voiceId: id }))}
                            onChange={(json) => setDraft((d) => ({ ...d, [f.key]: json }))}
                          />
                        ) : f.type === "webhook-url" ? (
                          <div className="flex gap-2 items-stretch">
                            <input
                              className="form-input text-[12px] flex-1"
                              readOnly
                              value={webhookUrl || "Set PUBLIC_APP_URL (ngrok) in .env, then reload"}
                            />
                            <button
                              type="button"
                              disabled={!webhookUrl}
                              className="px-3 rounded-lg bg-bg3 border border-bg4 text-[12px] font-semibold text-text2 hover:text-text cursor-pointer disabled:opacity-50"
                              onClick={() => {
                                if (!webhookUrl) return;
                                navigator.clipboard?.writeText(webhookUrl)
                                  .then(() => showToast("Webhook URL copied"))
                                  .catch(() => showToast("Couldn't copy", "error"));
                              }}
                            >
                              Copy
                            </button>
                          </div>
                        ) : f.options ? (
                          <select className="form-input text-[13px]" value={value(f.key) || f.options[0]} onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))}>
                            {f.options.map((o) => <option key={o} value={o}>{o === "true" ? "Yes" : o === "false" ? "No" : o}</option>)}
                          </select>
                        ) : f.type === "textarea" ? (
                          <textarea className="form-input text-[13px]" rows={4} placeholder={f.placeholder} value={value(f.key)} onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))} />
                        ) : (
                          <input
                            className="form-input text-[13px]"
                            type={isSecret ? "password" : "text"}
                            autoComplete="off"
                            placeholder={isSecret ? (saved.startsWith(MASK) ? `Saved (${saved}) - type to replace` : "Not set") : f.placeholder}
                            value={isSecret ? draft[f.key] ?? "" : value(f.key)}
                            onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))}
                          />
                        )}
                        {f.hint && <span className="text-[11px] text-text3">{f.hint}</span>}
                        {f.type === "webhook-url" && f.key === "waWebhookUrl" && (
                          <span className="text-[11px] text-text3">
                            In Meta → WhatsApp → Configuration, paste this Callback URL, use your Webhook Verify Token, and subscribe to <b>messages</b>.
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {!loading && openSection === "whatsapp" && (
                <div className="mt-5 pt-4 border-t border-bg4 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold text-text2">Meta WhatsApp Templates</span>
                    {waTemplatesLoading && <span className="text-[11px] text-text3">Loading…</span>}
                  </div>
                  {waTemplatesError && <p className="text-[11.5px] text-red-400 m-0">{waTemplatesError}</p>}
                  {!waTemplatesLoading && !waTemplatesError && waTemplates.length === 0 && (
                    <p className="text-[11.5px] text-text3 m-0">No Meta templates found (only available for Meta Cloud API).</p>
                  )}
                  {waTemplates.length > 0 && (
                    <div className="flex flex-col gap-2 max-h-56 overflow-y-auto pr-1">
                      {waTemplates.map((t) => {
                        const isApproved = t.status === "APPROVED";
                        const isPicked = selectedTemplate === t.name;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            disabled={!isApproved}
                            onClick={() => {
                              setSelectedTemplate(isPicked ? "" : t.name);
                              setTemplateParams([]);
                            }}
                            className="text-left p-2.5 rounded-lg border transition-colors cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed"
                            style={{
                              background: isPicked ? "rgba(16,185,129,0.08)" : "var(--color-bg3)",
                              borderColor: isPicked ? "rgba(16,185,129,0.45)" : "var(--color-bg4)",
                            }}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[12px] font-semibold text-text truncate">{t.name}</span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-bg2 text-text3">{t.language}</span>
                                <span
                                  className="text-[10px] font-bold px-1.5 py-0.5 rounded"
                                  style={{
                                    background: isApproved ? "rgba(16,185,129,0.12)" : "rgba(245,158,11,0.12)",
                                    color: isApproved ? "#10b981" : "#f59e0b",
                                  }}
                                >
                                  {t.status}
                                </span>
                              </div>
                            </div>
                            {t.bodyText && (
                              <p className="text-[11px] text-text3 m-0 mt-1 line-clamp-2 whitespace-pre-wrap">{t.bodyText}</p>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {!loading && isElevenLabsVoice && (
                <div className="mt-5 flex flex-col gap-4">
                  <ElevenLabsSetupPanel
                    agentId={agentId}
                    apiKey={draft.voiceApiKey ?? ""}
                    onAgentIdChange={(id) => setDraft((d) => ({ ...d, elevenLabsAgentId: id }))}
                    onSynced={async () => {
                      try {
                        const fresh = await crmFetch(`/api/settings?agentId=${agentId}`).then((r) => r.json());
                        if (fresh && typeof fresh === "object" && !fresh.error) setStored(fresh);
                        setDraft((d) => {
                          const next = { ...d };
                          delete next.voiceApiKey;
                          delete next.elevenLabsAgentId;
                          return next;
                        });
                      } catch { /* ignore */ }
                      setHealthKey((k) => k + 1);
                      setVoiceStudioKey((k) => k + 1);
                    }}
                  />
                  <ElevenLabsVoiceStudio
                    key={`${agentId}-${voiceStudioKey}`}
                    agentId={agentId}
                    greeting={stored.callGreeting || ""}
                    hideVoicePicker
                    hideSaveButton
                    studioRef={voiceStudioRef}
                    voiceIdOverride={value("voiceId") || undefined}
                    onSaved={(voiceId) => {
                      setStored((s) => ({ ...s, voiceId }));
                      setHealthKey((k) => k + 1);
                    }}
                  />
                </div>
              )}

              {!loading && testChannel && (
                <div className="mt-5 pt-4 border-t border-bg4 flex flex-col gap-2">
                  <span className="text-[12px] font-semibold text-text2">
                    {testChannel === "email"
                      ? "Test email"
                      : testChannel === "voice"
                        ? "Test AI call"
                        : `Test ${testChannel === "sms" ? "SMS" : "WhatsApp"}`}
                  </span>
                  <span className="text-[11.5px] text-text3">
                    {testChannel === "email"
                      ? "Save your changes first, then send a test email to your account."
                      : "Save your changes first, then enter a phone number with country code to test."}
                  </span>
                  {testChannel === "whatsapp" && waTemplates.some((t) => t.status === "APPROVED") && (
                    <select
                      className="form-input text-[12.5px] py-1.5"
                      value={selectedTemplate}
                      onChange={(e) => { setSelectedTemplate(e.target.value); setTemplateParams([]); }}
                    >
                      <option value="">Plain text message (requires 24h window)</option>
                      {waTemplates.filter((t) => t.status === "APPROVED").map((t) => (
                        <option key={t.id} value={t.name}>
                          Template: {t.name} ({t.language})
                        </option>
                      ))}
                    </select>
                  )}
                  {testChannel === "whatsapp" && activeTemplate && activeTemplate.paramCount > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {Array.from({ length: activeTemplate.paramCount }, (_, idx) => (
                        <input
                          key={idx}
                          type="text"
                          className="form-input text-[12px] py-1.5 px-2.5"
                          placeholder={`Template param {{${idx + 1}}}`}
                          value={templateParams[idx] ?? ""}
                          onChange={(e) => {
                            const next = [...templateParams];
                            next[idx] = e.target.value;
                            setTemplateParams(next);
                          }}
                        />
                      ))}
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    {testChannel !== "email" && (
                      <input
                        type="tel"
                        className="form-input text-[12.5px] py-1.5 px-3 flex-1 min-w-0"
                        placeholder="+91 98765 43210"
                        value={testTo}
                        onChange={(e) => setTestTo(e.target.value)}
                      />
                    )}
                    <button
                      type="button"
                      disabled={testing || (testChannel !== "email" && !testTo.trim())}
                      onClick={runChannelTest}
                      className="shrink-0 flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[12.5px] font-bold text-white bg-emerald-600 cursor-pointer disabled:opacity-50 border-none"
                    >
                      <IconSend size={14} /> {testing ? "Sending…" : testChannel === "voice" ? "Test call" : "Send test"}
                    </button>
                  </div>
                  {testResult && (
                    <p className="text-[12px] m-0" style={{ color: testResult.ok ? "#10b981" : "#ef4444" }}>
                      {testResult.message}
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between flex-wrap gap-3 p-4 border-t border-bg4 bg-bg2">
              {customer && customer.agents.length > 1 ? (
                <label className="flex items-center gap-2 text-[12.5px] text-text2 cursor-pointer">
                  <input type="checkbox" checked={applyToAll} onChange={(e) => setApplyToAll(e.target.checked)} />
                  Save to all {customer.agents.length} of this customer&rsquo;s workspaces
                </label>
              ) : <span />}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={closeDrawer}
                  className="px-3.5 py-2 rounded-lg text-[13px] font-semibold bg-bg3 border border-bg4 text-text2 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={save}
                  disabled={saving || loading}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-[13px] font-bold text-white cursor-pointer disabled:opacity-50 border-none"
                  style={{ background: "linear-gradient(135deg,var(--color-primary),var(--color-primary-light))" }}
                >
                  <IconCheck size={15} /> {saving ? "Saving…" : `Save ${current.title}`}
                </button>
              </div>
            </div>
          </aside>
        </div>,
        document.body
      )}
    </div>
  );
}

function parseVoices(raw: string): { id: string; name: string }[] {
  try {
    const list = JSON.parse(raw || "[]");
    return Array.isArray(list) ? list.filter((v) => v && v.id).map((v) => ({ id: String(v.id), name: String(v.name || v.id) })) : [];
  } catch {
    return [];
  }
}

interface AccountVoice { id: string; name: string; gender?: string; desc?: string; previewUrl?: string | null; freePlanOk?: boolean }

/**
 * Which voices the customer may switch between. Gemini: tick from its voice list.
 * ElevenLabs: tick from the voices in that workspace's ElevenLabs account, or add one by ID.
 */
function VoicesField({ agentId, provider, raw, onChange, reloadKey, defaultId, onDefault }: {
  agentId: string; provider: string; raw: string; onChange: (json: string) => void;
  /** changes when the saved API key changes, so the account's voices are fetched again */
  reloadKey?: string;
  /** the voice calls use (voiceId); ★ sets it */
  defaultId?: string;
  onDefault?: (id: string) => void;
}) {
  const showToast = useAppStore((s) => s.showToast);
  const list = parseVoices(raw);
  const chosen = new Set(list.map((v) => v.id));
  const isGemini = provider === "Google Gemini" || provider === "Gemini";
  const [account, setAccount] = useState<AccountVoice[] | null>(null);
  const [extraId, setExtraId] = useState("");
  const [showLibrary, setShowLibrary] = useState(false);
  const [addingId, setAddingId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [reloads, setReloads] = useState(0);
  useEffect(() => {
    if (isGemini) return;
    setAccount(null);
    crmFetch(`/api/superadmin/voices?agentId=${agentId}&r=${reloads}${reloads > 0 ? "&fresh=1" : ""}`)
      .then((r) => r.json())
      .then((d) => setAccount(d.voices ?? []))
      .catch(() => setAccount([]));
  }, [agentId, isGemini, reloadKey, reloads]);

  const all: AccountVoice[] = isGemini
    ? GEMINI_VOICES.map((v) => ({ id: v.id, name: v.name, gender: v.gender, desc: v.desc, freePlanOk: true }))
    : account ?? [];
  const shortName = (n: string) => n.split(/\s+-\s+/)[0].trim();
  const toggle = (v: AccountVoice, on: boolean) =>
    onChange(JSON.stringify(on ? [...list, { id: v.id, name: shortName(v.name) }] : list.filter((x) => x.id !== v.id)));

  async function handleAddLibraryVoice(v: LibraryVoiceOption) {
    if (!v.publicOwnerId) return;
    setAddingId(v.voiceId);
    try {
      const res = await crmFetch("/api/superadmin/voices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agentId, voiceId: v.voiceId, publicOwnerId: v.publicOwnerId, voiceName: v.name }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Couldn't add voice");
      if (Array.isArray(data.voices)) setAccount(data.voices);
      const addedId = data.id || v.voiceId;
      const addedName = shortName(data.name || v.name);
      if (!chosen.has(addedId)) {
        onChange(JSON.stringify([...list, { id: addedId, name: addedName }]));
      }
      showToast(`Added "${addedName}" and enabled it for this client.`, "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Couldn't add voice", "error");
    } finally {
      setAddingId(null);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3 text-[12px]">
        <button type="button" className="text-text2 underline cursor-pointer bg-transparent border-none p-0" onClick={() => onChange(JSON.stringify(all.map((v) => ({ id: v.id, name: shortName(v.name) }))))}>Select all</button>
        <button type="button" className="text-text2 underline cursor-pointer bg-transparent border-none p-0" onClick={() => onChange("[]")}>Clear</button>
        <span className="text-text3">{chosen.size} chosen</span>
        {!isGemini && <button type="button" className="ml-auto text-text2 underline cursor-pointer bg-transparent border-none p-0" onClick={() => setReloads((n) => n + 1)}>Reload voices</button>}
      </div>
      {defaultId && <span className="text-[12px] text-text3">★ Default voice: <strong className="text-text2">{shortName(all.find((v) => v.id === defaultId)?.name || list.find((v) => v.id === defaultId)?.name || defaultId)}</strong></span>}
      {!isGemini && account === null && <span className="text-[12px] text-text3">Loading voices from the account…</span>}
      {!isGemini && account?.length === 0 && <span className="text-[12px]" style={{ color: "#f59e0b" }}>No voices found - check the ElevenLabs API key above (paste a working key and Save), then Reload voices.</span>}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
        {all.map((v) => (
          <div key={v.id} className="flex items-start gap-2 p-2 rounded-lg border border-bg4 bg-bg3">
            <input type="checkbox" className="mt-0.5" checked={chosen.has(v.id)} onChange={(e) => toggle(v, e.target.checked)} />
            <span className="text-[12px] leading-tight flex-1 min-w-0">
              <strong className="text-text">{shortName(v.name)}</strong>{v.gender && <span className="text-text3"> ({v.gender})</span>}
              {v.desc && <><br /><span className="text-text3 text-[11px]">{v.desc}</span></>}
              {!isGemini && !v.freePlanOk && <><br /><span className="text-[10.5px]" style={{ color: "#f59e0b" }}>Needs a paid voice plan to speak live</span></>}
            </span>
            {onDefault && (
              <button
                type="button"
                title={v.id === defaultId ? "Default voice for calls" : "Make this the default voice"}
                className="text-[12px] px-1 bg-transparent border-none cursor-pointer"
                style={{ color: v.id === defaultId ? "#f59e0b" : "var(--color-text3)" }}
                onClick={() => {
                  onDefault(v.id);
                  if (!chosen.has(v.id)) toggle(v, true); // the default is always one of the client's voices
                }}
              >{v.id === defaultId ? "★" : "☆"}</button>
            )}
            {v.previewUrl && (
              <button
                type="button"
                title="Play sample"
                className="text-[11px] px-1.5 py-0.5 rounded bg-bg2 border border-bg4 text-text2 cursor-pointer"
                onClick={() => { audioRef.current?.pause(); audioRef.current = new Audio(v.previewUrl!); audioRef.current.play().catch(() => {}); }}
              >▶</button>
            )}
          </div>
        ))}
      </div>
      {!isGemini && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowLibrary((v) => !v)}
              className="text-[12px] font-semibold text-purple-400 hover:text-purple-300 underline bg-transparent border-none cursor-pointer p-0 text-left"
            >
              {showLibrary ? "Hide Indian & Hindi voices (Pro / Library)" : "★ Browse Indian & Hindi voices (Pro / Library)"}
            </button>
          </div>
          {showLibrary && (
            <div className="rounded-xl border border-bg4 bg-bg2 p-3">
              <VoicePicker
                libraryOnly
                agentId={agentId}
                accountVoices={[]}
                selectedId={defaultId || ""}
                addedIds={chosen}
                actionLabel="Add"
                busyId={addingId}
                onSelect={handleAddLibraryVoice}
                onRemove={(v) => {
                  onChange(JSON.stringify(list.filter((x) => x.id !== v.voiceId)));
                  if (defaultId === v.voiceId) onDefault?.("");
                  showToast(`Removed "${shortName(v.name)}" from this client's voices.`);
                }}
              />
            </div>
          )}
          <div className="flex items-center gap-2">
            <input className="form-input text-[12.5px] flex-1" placeholder="Add another voice: voiceId | Name" value={extraId} onChange={(e) => setExtraId(e.target.value)} />
            <button
              type="button"
              className="px-3 py-1.5 rounded-lg text-[12px] font-semibold bg-bg3 border border-bg4 text-text cursor-pointer"
              onClick={() => {
                const [id, name] = extraId.split("|").map((x) => x.trim());
                if (!id || chosen.has(id)) return;
                onChange(JSON.stringify([...list, { id, name: name || id }]));
                setExtraId("");
              }}
            >Add</button>
          </div>
        </div>
      )}
      {list.filter((v) => !all.some((a) => a.id === v.id)).map((v) => (
        <span key={v.id} className="text-[12px] text-text2">
          {v.name} <span className="text-text3 font-mono">({v.id})</span>{" "}
          <button type="button" className="underline text-text3 bg-transparent border-none cursor-pointer p-0" onClick={() => onChange(JSON.stringify(list.filter((x) => x.id !== v.id)))}>remove</button>
        </span>
      ))}
    </div>
  );
}
