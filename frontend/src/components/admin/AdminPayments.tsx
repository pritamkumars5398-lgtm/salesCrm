"use client";
import { crmFetch } from "@/lib/api/client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { IconDeviceFloppy, IconLoader2, IconEye, IconEyeOff } from "@tabler/icons-react";
import { PLANS, type PlanId } from "@/lib/plans";
import type { TopUpField } from "@/lib/topups";
import { useAppStore } from "@/store/useAppStore";
import { PageHeader, Stat, Card, inr, fmtDate, FEATURE_LABEL } from "./ui";
import { formatMoney } from "@/lib/i18n/currency";

interface Row {
  id: string; clientId: string; client: string; kind: string; planId?: PlanId; topUpField?: TopUpField; topUpUnits?: number;
  amount: number; currency?: string; status: string; createdAt: string; periodEnd?: string; fake: boolean; failureReason?: string;
}

interface BillingConfig {
  mode: "fake" | "real";
  source: "db" | "env";
  keyId: string;
  keySecretSet: boolean;
  webhookSecretSet: boolean;
  keySecretHint: string;
  webhookSecretHint: string;
  enabled: boolean;
  warning?: string;
}

export default function AdminPayments() {
  const { showToast } = useAppStore();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [kind, setKind] = useState<"all" | "plan" | "topup" | "failed">("all");

  const [cfg, setCfg] = useState<BillingConfig | null>(null);
  const [mode, setMode] = useState<"fake" | "real">("fake");
  const [keyId, setKeyId] = useState("");
  const [keySecret, setKeySecret] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");
  const [showSecret, setShowSecret] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadConfig = useCallback(async () => {
    try {
      const res = await crmFetch("/api/admin/billing");
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Couldn't load billing config");
      setCfg(d);
      setMode(d.mode);
      setKeyId(d.keyId || "");
      setKeySecret("");
      setWebhookSecret("");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Couldn't load billing config", "error");
    }
  }, [showToast]);

  useEffect(() => {
    crmFetch("/api/admin/payments").then((r) => r.json()).then((d) => setRows(d.payments ?? [])).catch(() => setRows([]));
    loadConfig();
  }, [loadConfig]);

  async function saveConfig() {
    setSaving(true);
    try {
      const body: Record<string, unknown> = { mode, keyId };
      if (keySecret.trim()) body.keySecret = keySecret.trim();
      if (webhookSecret.trim()) body.webhookSecret = webhookSecret.trim();
      const res = await crmFetch("/api/admin/billing", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const d = await res.json();
      if (!res.ok) {
        showToast(d.error || "Couldn't save", "error");
        return;
      }
      setCfg(d);
      setMode(d.mode);
      setKeyId(d.keyId || "");
      setKeySecret("");
      setWebhookSecret("");
      showToast(
        d.mode === "fake"
          ? "Fake payment mode on — plans activate without Razorpay"
          : d.enabled
            ? "Real Razorpay payments enabled"
            : "Saved — add Razorpay keys to take real payments",
        d.warning ? "error" : "success",
      );
      if (d.warning) showToast(d.warning, "error");
    } catch {
      showToast("Couldn't save billing config", "error");
    } finally {
      setSaving(false);
    }
  }

  const shown = useMemo(() => (rows ?? []).filter((r) => kind === "all" || (kind === "failed" ? r.status !== "paid" : r.kind === kind && r.status === "paid")), [rows, kind]);
  const paid = (rows ?? []).filter((r) => r.status === "paid" && !r.fake);

  return (
    <>
      <PageHeader title="Payments" sub="Payment mode, Razorpay keys, and every plan / top-up across clients" />

      <Card
        title="Payment gateway"
        sub="Fake = instant activate for testing. Real = Razorpay checkout. Admin settings override .env."
      >
        {!cfg ? (
          <p className="text-[13px] text-text3 m-0">Loading…</p>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-2">
              {([
                { id: "fake" as const, label: "Fake payments", hint: "No Razorpay — activate instantly" },
                { id: "real" as const, label: "Real Razorpay", hint: "Live / test keys from Razorpay" },
              ]).map((opt) => {
                const on = mode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMode(opt.id)}
                    className="text-left px-4 py-3 rounded-xl border cursor-pointer min-w-[200px] flex-1"
                    style={{
                      background: on ? (opt.id === "fake" ? "rgba(16,185,129,0.1)" : "rgba(245,158,11,0.12)") : "var(--color-bg3)",
                      borderColor: on ? (opt.id === "fake" ? "rgba(16,185,129,0.45)" : "rgba(245,158,11,0.45)") : "var(--color-bg4)",
                    }}
                  >
                    <div className="text-[13px] font-bold" style={{ color: on ? (opt.id === "fake" ? "#10b981" : "#f59e0b") : "var(--color-text)" }}>
                      {opt.label}
                    </div>
                    <div className="text-[11.5px] text-text3 mt-0.5">{opt.hint}</div>
                  </button>
                );
              })}
            </div>

            <p className="text-[12px] text-text3 m-0">
              Now: <strong className="text-text2">{cfg.mode === "fake" ? "Fake" : "Real"}</strong>
              {cfg.enabled ? " · payments on" : " · payments off (need keys for Real)"}
              {" · "}source {cfg.source === "db" ? "admin panel" : ".env"}
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-semibold text-text2">Razorpay Key ID</span>
                <input
                  className="form-input text-[13px] font-mono"
                  placeholder="rzp_live_… or rzp_test_…"
                  value={keyId}
                  onChange={(e) => setKeyId(e.target.value)}
                  autoComplete="off"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-semibold text-text2">
                  Key Secret {cfg.keySecretSet ? <span className="text-text3 font-normal">(saved {cfg.keySecretHint})</span> : <span className="text-text3 font-normal">(not set)</span>}
                </span>
                <div className="relative">
                  <input
                    className="form-input text-[13px] font-mono w-full pr-10"
                    type={showSecret ? "text" : "password"}
                    placeholder={cfg.keySecretSet ? "Leave blank to keep current" : "Razorpay key secret"}
                    value={keySecret}
                    onChange={(e) => setKeySecret(e.target.value)}
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    className="absolute right-2 top-1/2 -translate-y-1/2 bg-transparent border-none cursor-pointer text-text3 p-1"
                    onClick={() => setShowSecret((v) => !v)}
                    aria-label={showSecret ? "Hide" : "Show"}
                  >
                    {showSecret ? <IconEyeOff size={16} /> : <IconEye size={16} />}
                  </button>
                </div>
              </label>
              <label className="flex flex-col gap-1 md:col-span-2">
                <span className="text-[12px] font-semibold text-text2">
                  Webhook secret {cfg.webhookSecretSet ? <span className="text-text3 font-normal">(saved {cfg.webhookSecretHint})</span> : <span className="text-text3 font-normal">(optional)</span>}
                </span>
                <input
                  className="form-input text-[13px] font-mono"
                  type="password"
                  placeholder={cfg.webhookSecretSet ? "Leave blank to keep current" : "From Razorpay Dashboard → Webhooks"}
                  value={webhookSecret}
                  onChange={(e) => setWebhookSecret(e.target.value)}
                  autoComplete="new-password"
                />
                <span className="text-[11px] text-text3">
                  Webhook URL: <span className="font-mono text-text2">/api/webhooks/razorpay</span> · events: payment.captured, order.paid, payment.failed
                </span>
              </label>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={saving}
                onClick={saveConfig}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-[13px] font-bold text-white border-none cursor-pointer disabled:opacity-50"
                style={{ background: "linear-gradient(135deg,#f59e0b,#d97706)" }}
              >
                {saving ? <IconLoader2 size={15} className="animate-spin" /> : <IconDeviceFloppy size={15} />}
                {saving ? "Saving…" : "Save payment settings"}
              </button>
            </div>
          </div>
        )}
      </Card>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Total received" value={inr(paid.reduce((s, r) => s + r.amount, 0))} color="#f59e0b" sub="real payments only" />
        <Stat label="Plans" value={inr(paid.filter((r) => r.kind !== "topup").reduce((s, r) => s + r.amount, 0))} />
        <Stat label="Top-ups" value={inr(paid.filter((r) => r.kind === "topup").reduce((s, r) => s + r.amount, 0))} />
        <Stat label="Failed" value={(rows ?? []).filter((r) => r.status !== "paid").length} color="#ef4444" />
      </div>
      <div className="flex gap-2 flex-wrap">
        {(["all", "plan", "topup", "failed"] as const).map((k) => (
          <button key={k} type="button" onClick={() => setKind(k)} className="px-3 py-1.5 rounded-lg text-[12.5px] font-semibold border cursor-pointer"
            style={{ background: kind === k ? "rgba(245,158,11,0.12)" : "transparent", borderColor: kind === k ? "rgba(245,158,11,0.4)" : "var(--color-bg4)", color: kind === k ? "#f59e0b" : "var(--color-text2)" }}>
            {{ all: "All", plan: "Plans", topup: "Top-ups", failed: "Failed" }[k]}
          </button>
        ))}
      </div>
      <div className="rounded-2xl border border-bg4 bg-bg2 overflow-x-auto">
        <table className="w-full text-[13px]" style={{ minWidth: 700 }}>
          <thead><tr className="text-left text-[11px] uppercase tracking-wide text-text3 border-b border-bg4">{["Date", "Client", "What", "Amount", "Status"].map((h) => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}</tr></thead>
          <tbody>
            {rows === null && <tr><td colSpan={5} className="px-4 py-6 text-text3">Loading…</td></tr>}
            {rows && shown.length === 0 && <tr><td colSpan={5} className="px-4 py-6 text-text3">No payments.</td></tr>}
            {shown.map((r) => (
              <tr key={r.id} className="border-b border-bg4 text-text2">
                <td className="px-4 py-2.5 whitespace-nowrap">{fmtDate(r.createdAt)}</td>
                <td className="px-4 py-2.5"><Link href={`/admin/clients/${r.clientId}`} className="font-semibold text-text no-underline hover:underline">{r.client}</Link></td>
                <td className="px-4 py-2.5">
                  {r.kind === "topup" ? `Top-up · +${r.topUpUnits} ${r.topUpField ? FEATURE_LABEL[r.topUpField].unit : ""}` : `${r.planId ? PLANS[r.planId]?.name : "Plan"} plan${r.periodEnd ? ` · until ${fmtDate(r.periodEnd)}` : ""}`}
                  {r.fake && <span className="ml-1.5 text-[10.5px] font-bold px-1.5 py-0.5 rounded bg-bg4 text-text3">TEST</span>}
                </td>
                <td className="px-4 py-2.5 font-semibold text-text">{formatMoney(r.amount, r.currency || "INR")}</td>
                <td className="px-4 py-2.5" style={{ color: r.status === "paid" ? "#10b981" : "#ef4444" }} title={r.failureReason}>{r.status === "paid" ? "Paid" : "Failed"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
