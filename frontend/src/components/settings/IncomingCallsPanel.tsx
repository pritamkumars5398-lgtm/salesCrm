"use client";
import { crmFetch } from "@/lib/api/client";
import { useCallback, useEffect, useState } from "react";
import {
  IconPhoneIncoming, IconCircleCheckFilled, IconAlertTriangle, IconCopy, IconLoader2, IconPlus, IconX, IconPlugConnected,
} from "@tabler/icons-react";
import { useAppStore } from "@/store/useAppStore";

type Status = {
  allowed: boolean;
  mode: "Off" | "Always" | "Calling hours only";
  aiNumber: string | null;
  ownNumbers: string[];
  connected: boolean;
  hoursNow: "open" | "closed";
  ready: boolean;
  problems: string[];
  urls: { answerUrl: string; hangupUrl: string } | null;
  plivo: { owned: boolean; voiceEnabled: boolean; linked: boolean; error?: string } | null;
  forwarding: { always: string; noAnswer: string; busy: string; unreachable: string; allOff: string } | null;
};

const MODES: { value: Status["mode"]; label: string; hint: string }[] = [
  { value: "Off", label: "Off", hint: "Callers hear a short message and you get a missed-call email." },
  { value: "Always", label: "Always answer", hint: "The AI answers any time, day or night." },
  { value: "Calling hours only", label: "Business hours only", hint: "The AI answers in your calling hours. After hours, callers hear your closed message." },
];

const KEYS = ["inboundMode", "inboundGreeting", "inboundAfterHoursMessage", "ownNumbers"] as const;

/**
 * Customer side of incoming AI calls: on/off, greeting, closed message, and
 * their own numbers that forward to the AI number (with the forwarding codes).
 * The platform admin sees the Plivo status and a Connect number button too.
 */
export default function IncomingCallsPanel({ readOnly }: { readOnly?: boolean }) {
  const { activeAgent, showToast, isSuperadmin } = useAppStore();
  const agentId = activeAgent?._id;
  const [status, setStatus] = useState<Status | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<Record<string, string>>({});
  const [newNumber, setNewNumber] = useState("");
  const [saving, setSaving] = useState(false);
  const [connecting, setConnecting] = useState(false);

  const load = useCallback(async () => {
    if (!agentId) return;
    const [s, st] = await Promise.all([
      crmFetch(`/api/settings?agentId=${agentId}`).then((r) => r.json()).catch(() => ({})),
      crmFetch(`/api/calls/inbound-setup?agentId=${agentId}`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]);
    const picked: Record<string, string> = {};
    for (const k of KEYS) picked[k] = s?.[k] ?? "";
    if (!picked.inboundMode) picked.inboundMode = "Off";
    setValues(picked);
    setSaved(picked);
    setStatus(st);
  }, [agentId]);

  useEffect(() => { load(); }, [load]);

  const own = (values.ownNumbers || "").split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean);
  const dirty = KEYS.some((k) => (values[k] ?? "") !== (saved[k] ?? ""));
  const set = (k: string, v: string) => setValues((p) => ({ ...p, [k]: v }));
  const locked = readOnly || !status?.allowed;

  async function save() {
    if (!agentId || !dirty) return;
    setSaving(true);
    const patch: Record<string, string> = {};
    for (const k of KEYS) if ((values[k] ?? "") !== (saved[k] ?? "")) patch[k] = values[k] ?? "";
    const res = await crmFetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ agentId, settings: patch }),
    }).catch(() => null);
    setSaving(false);
    if (!res?.ok) {
      const { error } = res ? await res.json().catch(() => ({ error: "" })) : { error: "" };
      showToast(error || "Could not save", "error");
      return;
    }
    showToast("Incoming calls saved");
    load();
  }

  async function connect() {
    if (!agentId) return;
    setConnecting(true);
    const res = await crmFetch("/api/calls/inbound-setup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ agentId }),
    }).catch(() => null);
    setConnecting(false);
    const body = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) { showToast(body.error || "Couldn't connect the number", "error"); return; }
    showToast(body.message || "Number connected");
    load();
  }

  function addNumber() {
    const n = newNumber.trim();
    if (!n) return;
    if (own.length >= 5) { showToast("Add at most 5 numbers", "error"); return; }
    set("ownNumbers", [...own, n].join(", "));
    setNewNumber("");
  }

  function copy(text: string) {
    navigator.clipboard?.writeText(text).then(() => showToast("Copied")).catch(() => showToast("Couldn't copy", "error"));
  }

  if (!status) {
    return <p className="text-[13px] text-text3">Loading incoming calls…</p>;
  }

  return (
    <div className="flex flex-col gap-5 max-w-[860px]">
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: "rgba(31,122,58,0.1)" }}>
          <IconPhoneIncoming size={20} style={{ color: "var(--color-primary)" }} />
        </span>
        <div>
          <h2 className="text-[18px] font-medium text-text m-0">Incoming calls & your number</h2>
          <p className="text-[13px] text-text2 m-0 mt-1">
            When someone calls, the AI picks up, talks to them, saves them as a lead and emails you.
          </p>
        </div>
      </div>

      {/* Status */}
      <div className="rounded-xl border border-bg4 bg-bg3/40 p-4 flex flex-col gap-2">
        <div className="flex items-center gap-2">
          {status.ready
            ? <IconCircleCheckFilled size={18} className="text-green-500" />
            : <IconAlertTriangle size={18} className="text-amber-500" />}
          <span className="text-[14px] font-medium text-text">
            {status.ready
              ? `Ready - the AI answers ${status.aiNumber}${status.mode === "Calling hours only" ? ` in business hours (now ${status.hoursNow})` : ""}.`
              : status.mode === "Off" && status.allowed && !status.problems.length
                ? "Incoming calls are switched off."
                : "Not ready yet"}
          </span>
        </div>
        {status.problems.map((p) => (
          <p key={p} className="text-[12.5px] text-text m-0 pl-6">• {p}</p>
        ))}
        {status.aiNumber && (
          <p className="text-[12.5px] text-text2 m-0 pl-6">AI number: <b className="font-medium text-text">{status.aiNumber}</b> (this also shows as caller ID when the AI calls your leads)</p>
        )}
      </div>

      {/* On / off */}
      <div className="flex flex-col gap-2">
        <span className="text-[13px] font-medium text-text">When should the AI answer?</span>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
          {MODES.map((m) => {
            const on = (values.inboundMode || "Off") === m.value;
            return (
              <button
                key={m.value}
                type="button"
                disabled={locked}
                onClick={() => set("inboundMode", m.value)}
                className={`text-left rounded-xl border p-3 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${on ? "border-primary bg-primary/5" : "border-bg4 bg-bg3/40"}`}
              >
                <div className="text-[13px] font-medium text-text">{m.label}</div>
                <div className="text-[11.5px] text-text3 mt-0.5">{m.hint}</div>
              </button>
            );
          })}
        </div>
        {!status.allowed && (
          <p className="text-[12px] text-text2 m-0">Incoming calls need to be switched on for your account by the platform admin first.</p>
        )}
      </div>

      {/* Messages */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-[13px] font-medium text-text">What the AI says first</span>
          <textarea
            className="form-input text-[13px]"
            rows={3}
            maxLength={400}
            disabled={locked}
            placeholder="Blank = &quot;Hello, thank you for calling {{brand}}. This is {{agent}}. How can I help you today?&quot;"
            value={values.inboundGreeting || ""}
            onChange={(e) => set("inboundGreeting", e.target.value)}
          />
          <span className="text-[11.5px] text-text3">{"{{brand}}"} = your business name, {"{{agent}}"} = the AI's name.</span>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[13px] font-medium text-text">Message when closed or switched off</span>
          <textarea
            className="form-input text-[13px]"
            rows={3}
            maxLength={400}
            disabled={locked}
            placeholder="Blank = &quot;Thank you for calling. We are closed right now. We will call you back during business hours.&quot;"
            value={values.inboundAfterHoursMessage || ""}
            onChange={(e) => set("inboundAfterHoursMessage", e.target.value)}
          />
          <span className="text-[11.5px] text-text3">Read out, then the call ends. You get a missed-call email.</span>
        </label>
      </div>

      {/* Own numbers */}
      <div className="rounded-xl border border-bg4 p-4 flex flex-col gap-3">
        <div>
          <span className="text-[14px] font-medium text-text">Use your own number</span>
          <p className="text-[12.5px] text-text2 m-0 mt-1">
            Keep your mobile or office number. Turn on call forwarding to the AI number, and your customers keep calling the number they know.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {own.map((n) => (
            <span key={n} className="inline-flex items-center gap-1.5 rounded-lg bg-bg3 border border-bg4 px-2.5 py-1 text-[12.5px] text-text">
              {n}
              {!locked && (
                <button type="button" aria-label={`Remove ${n}`} className="text-text3 hover:text-text cursor-pointer" onClick={() => set("ownNumbers", own.filter((x) => x !== n).join(", "))}>
                  <IconX size={13} />
                </button>
              )}
            </span>
          ))}
          {!own.length && <span className="text-[12.5px] text-text3">No numbers added.</span>}
        </div>
        {!locked && (
          <div className="flex gap-2">
            <input
              className="form-input text-[13px] flex-1"
              placeholder="+91 98765 43210"
              value={newNumber}
              onChange={(e) => setNewNumber(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addNumber(); } }}
            />
            <button type="button" onClick={addNumber} className="px-3 rounded-lg bg-bg3 border border-bg4 text-[12.5px] text-text cursor-pointer inline-flex items-center gap-1">
              <IconPlus size={14} /> Add
            </button>
          </div>
        )}

        {status.forwarding && (
          <div className="flex flex-col gap-1.5">
            <span className="text-[12.5px] font-medium text-text">Dial one of these on your own phone (most Indian networks):</span>
            {[
              { label: "Only when you don't pick up (recommended)", code: status.forwarding.noAnswer },
              { label: "All calls, always", code: status.forwarding.always },
              { label: "When you're busy on another call", code: status.forwarding.busy },
              { label: "When your phone is off or out of network", code: status.forwarding.unreachable },
              { label: "Turn all forwarding off", code: status.forwarding.allOff },
            ].map((f) => (
              <div key={f.code} className="flex items-center justify-between gap-2 rounded-lg bg-bg3/40 border border-bg4 px-3 py-2">
                <span className="text-[12.5px] text-text">{f.label}</span>
                <button type="button" onClick={() => copy(f.code)} className="inline-flex items-center gap-1.5 font-mono text-[12.5px] text-text cursor-pointer">
                  {f.code} <IconCopy size={13} className="text-text3" />
                </button>
              </div>
            ))}
            <p className="text-[11.5px] text-text3 m-0">
              Your phone company may charge for forwarded calls. Calls the AI makes to your leads always show the AI number, not your own number.
            </p>
          </div>
        )}
      </div>

      {!readOnly && (
        <div className="flex gap-2">
          <button
            type="button"
            disabled={!dirty || saving}
            onClick={save}
            className="px-4 py-2 rounded-lg text-[13px] font-medium text-white cursor-pointer disabled:opacity-50"
            style={{ background: "var(--color-primary)" }}
          >
            {saving ? "Saving…" : "Save"}
          </button>
          {dirty && <button type="button" onClick={() => setValues(saved)} className="px-3 py-2 rounded-lg text-[13px] text-text2 cursor-pointer">Discard</button>}
        </div>
      )}

      {/* Platform admin only */}
      {isSuperadmin && (
        <div className="rounded-xl border border-red-500/20 bg-red-500/5 p-4 flex flex-col gap-2">
          <span className="text-[13px] font-medium text-text">Admin: connect the number in Plivo</span>
          {status.plivo && (
            <p className="text-[12.5px] text-text m-0">
              {status.plivo.error
                ? status.plivo.error
                : `On this Plivo account: yes · voice: ${status.plivo.voiceEnabled ? "on" : "off"} · pointed at SalesOS: ${status.plivo.linked ? "yes" : "no"}`}
            </p>
          )}
          {status.urls && (
            <>
              {[["Answer URL", status.urls.answerUrl], ["Hangup URL", status.urls.hangupUrl]].map(([label, url]) => (
                <div key={label} className="flex gap-2 items-center">
                  <span className="text-[12px] text-text2 w-24 shrink-0">{label}</span>
                  <input readOnly className="form-input text-[11.5px] flex-1" value={url} />
                  <button type="button" onClick={() => copy(url)} className="px-2.5 py-1.5 rounded-lg bg-bg3 border border-bg4 text-[12px] cursor-pointer">Copy</button>
                </div>
              ))}
            </>
          )}
          <div>
            <button
              type="button"
              disabled={connecting || !status.allowed}
              onClick={connect}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-bg3 border border-bg4 text-[12.5px] text-text cursor-pointer disabled:opacity-50"
            >
              {connecting ? <IconLoader2 size={14} className="animate-spin" /> : <IconPlugConnected size={14} />}
              {status.connected ? "Connect number again" : "Connect number"}
            </button>
          </div>
          <p className="text-[11.5px] text-text3 m-0">
            Creates a Plivo application for this workspace with the two URLs above and links the AI number to it.
            {!status.allowed && " Turn on \"Incoming AI calls allowed\" in Admin → this client → Phone calls first."}
          </p>
        </div>
      )}
    </div>
  );
}
