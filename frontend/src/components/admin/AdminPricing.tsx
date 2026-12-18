"use client";
import { crmFetch } from "@/lib/api/client";
import { useAppStore } from "@/store/useAppStore";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { IconCalculator, IconCheck, IconRefresh, IconTrendingUp } from "@tabler/icons-react";
import { PLANS, type PlanId } from "@/lib/plans";
import { SMS_COMING_SOON } from "@/lib/constants/coming-soon";
import { Card, PageHeader, Stat, usd } from "./ui";
import {
  DEFAULT_UNIT_COSTS,
  estimateCogs,
  loadUnitCosts,
  saveUnitCosts,
  suggestedPrice,
  type UnitCosts,
  type UsageSnapshot,
} from "@/lib/platform-costs";
import { CREDIT_RATE_LABELS } from "@/lib/credits";

/** Dynamic provider reference rows showing both canonical USD ($) and live daily-FX INR (₹). */
function buildProviderCostRows(costs: UnitCosts, usdInr: number): { provider: string; what: string; usdCogs: string; inrCogs: string; note?: string }[] {
  const toInr = (usdVal: number) => `₹${(usdVal * usdInr).toFixed(2)}`;
  return [
    { provider: "Plivo", what: "Voice telephony", usdCogs: `$${costs.plivoMinuteUSD.toFixed(4)} / min`, inrCogs: `${toInr(costs.plivoMinuteUSD)} / min`, note: "PSTN routing" },
    { provider: "ElevenLabs Agents", what: "Voice AI", usdCogs: `$${costs.elevenLabsMinuteUSD.toFixed(2)} / min`, inrCogs: `${toInr(costs.elevenLabsMinuteUSD)} / min`, note: `1 USD = ₹${usdInr.toFixed(2)}` },
    { provider: "Call total", what: "Plivo + ElevenLabs", usdCogs: `$${costs.callMinuteUSD.toFixed(4)} / min`, inrCogs: `${toInr(costs.callMinuteUSD)} / min`, note: "Used for call COGS" },
    { provider: "Meta WhatsApp", what: "Marketing / utility", usdCogs: `$${costs.whatsappMarketingUSD.toFixed(4)} / $${costs.whatsappUtilityUSD.toFixed(4)}`, inrCogs: `${toInr(costs.whatsappMarketingUSD)} / ${toInr(costs.whatsappUtilityUSD)} per msg`, note: "Cloud API" },
    { provider: "WA blend (outreach)", what: "~70% marketing", usdCogs: `$${costs.whatsappUSD.toFixed(4)} / msg`, inrCogs: `${toInr(costs.whatsappUSD)} / msg`, note: "Default WA COGS" },
    { provider: "Email", what: "SMTP / Resend", usdCogs: `$${costs.emailUSD.toFixed(4)}`, inrCogs: toInr(costs.emailUSD), note: "Per email" },
    { provider: "SMS", what: "SMS gateway", usdCogs: `$${costs.smsUSD.toFixed(4)}`, inrCogs: toInr(costs.smsUSD), note: "Per SMS" },
    { provider: "Leads", what: "Apify / import", usdCogs: `$${costs.leadUSD.toFixed(4)}`, inrCogs: toInr(costs.leadUSD), note: "Per lead" },
    { provider: "AI assistant", what: "LLM tokens", usdCogs: `$${costs.assistantPer1kUSD.toFixed(4)} / 1k tokens`, inrCogs: `${toInr(costs.assistantPer1kUSD)} / 1k tokens`, note: "Groq / low-cost LLMs" },
  ];
}

const PLAN_ORDER: PlanId[] = ["free", "starter", "growth", "pro"];

type LiveRates = Record<keyof typeof CREDIT_RATE_LABELS, number>;

/** Build a realistic usage mix bounded by the plan's actual `creditsPerMonth` grant and live credit rates. */
function planUsageForCredits(
  creditsPerMonth: number,
  rates: LiveRates,
  avgCallMinutes: number,
): UsageSnapshot {
  const grant = Math.max(0, creditsPerMonth);
  const callRate = Math.max(1, rates.callMinute || 20);
  const waRate = Math.max(1, rates.whatsappMessage || 1);
  const leadRate = Math.max(1, rates.lead || 2);
  const emailRate = Math.max(1, rates.email || 1);
  const asstRate = Math.max(1, rates.assistant1k || 1);
  const minsPerCall = Math.max(0.5, avgCallMinutes || 2);

  return {
    calls: Math.round((grant * 0.60) / (callRate * minsPerCall)),
    whatsapp: Math.round((grant * 0.15) / waRate),
    leads: Math.round((grant * 0.12) / leadRate),
    emails: Math.round((grant * 0.08) / emailRate),
    sms: 0,
    assistantTokens: Math.round((grant * 0.05) / asstRate) * 1000,
  };
}

function creditsForSnapshot(snap: UsageSnapshot, rates: LiveRates, avgCallMinutes: number): number {
  const mins = snap.callMinutes ?? snap.calls * avgCallMinutes;
  return Math.round(
    mins * (rates.callMinute ?? 20) +
    snap.whatsapp * (rates.whatsappMessage ?? 1) +
    snap.leads * (rates.lead ?? 2) +
    snap.emails * (rates.email ?? 1) +
    (SMS_COMING_SOON ? 0 : snap.sms * (rates.sms ?? 2)) +
    (snap.assistantTokens / 1000) * (rates.assistant1k ?? 1),
  );
}

function CostField({
  label,
  hint,
  value,
  onChange,
  step = 0.01,
}: {
  label: string;
  hint: string;
  value: number;
  onChange: (n: number) => void;
  step?: number;
}) {
  return (
    <label className="flex flex-col gap-1 min-w-0">
      <span className="text-[12px] font-semibold text-text2">{label}</span>
      <input
        type="number"
        min={0}
        step={step}
        className="form-input text-[13px] font-mono"
        value={value}
        onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
      />
      <span className="text-[11px] text-text3">{hint}</span>
    </label>
  );
}

function UsageSlider({
  label,
  value,
  max,
  step,
  onChange,
  unit,
}: {
  label: string;
  value: number;
  max: number;
  step: number;
  onChange: (n: number) => void;
  unit: string;
}) {
  return (
    <div>
      <div className="flex justify-between text-[12.5px] font-semibold mb-1.5">
        <span className="text-text2">{label}</span>
        <span style={{ color: "var(--color-primary)" }}>{value.toLocaleString("en-IN")} {unit}</span>
      </div>
      <input
        type="range"
        min={0}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full"
        style={{ accentColor: "var(--color-primary)" }}
      />
    </div>
  );
}

export default function AdminPricing() {
  const [costs, setCosts] = useState<UnitCosts>(DEFAULT_UNIT_COSTS);
  const [markup, setMarkup] = useState(80);
  const [usage, setUsage] = useState<UsageSnapshot>({
    leads: 200,
    whatsapp: 500,
    sms: 0,
    calls: 30,
    emails: 1000,
    assistantTokens: 300000,
  });
  const showToast = useAppStore((s) => s.showToast);
  const [loaded, setLoaded] = useState(false);
  const [livePricing, setLivePricing] = useState<{
    baseCurrency?: "USD";
    creditRates: Record<keyof typeof CREDIT_RATE_LABELS, number>;
    plans: Record<PlanId, { name: string; priceUSD: number; priceINR: number; creditsPerMonth: number }>;
    topUpPacks: { id: string; units: number; priceUSD: number; priceINR: number }[];
    currencyOverrides: Record<string, { currency: string; enabled: boolean; plans?: Partial<Record<PlanId, number>>; topUpPacks?: Record<string, number> }>;
    fx?: { rates: Record<string, number>; updatedAt: string; source: string };
    supportedCurrencies?: { code: string; symbol: string; name: string; country: string }[];
  } | null>(null);
  const [savingPricing, setSavingPricing] = useState(false);

  useEffect(() => {
    setCosts(loadUnitCosts());
    crmFetch("/api/admin/pricing")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.creditRates) setLivePricing(d); })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  async function saveLivePricing() {
    if (!livePricing) return;
    setSavingPricing(true);
    try {
      const res = await crmFetch("/api/admin/pricing", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(livePricing),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to save pricing");
      setLivePricing(data);
      showToast("Live credit rates, plans & packs saved to DB!", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to save pricing", "error");
    } finally {
      setSavingPricing(false);
    }
  }

  function patchCosts(patch: Partial<UnitCosts>) {
    setCosts((prev) => {
      const next = { ...prev, ...patch };
      saveUnitCosts(next);
      return next;
    });
  }

  const calculatorRef = useRef<HTMLDivElement | null>(null);
  const DEFAULT_USD_BASE: Record<PlanId, number> = { free: 0, starter: 12, growth: 29, pro: 59 };
  const planPriceUsd = (id: PlanId) => livePricing?.plans?.[id]?.priceUSD ?? DEFAULT_USD_BASE[id];
  const planCreditsGrant = (id: PlanId) => livePricing?.plans?.[id]?.creditsPerMonth ?? PLANS[id].creditsPerMonth;
  const activeRates: LiveRates = livePricing?.creditRates ?? {
    callMinute: 20,
    whatsappMessage: 1,
    lead: 2,
    email: 1,
    sms: 2,
    assistant1k: 1,
  };
  const usdInr = livePricing?.fx?.rates?.INR ?? 85;
  const fxSourceLabel = livePricing?.fx?.source ? `${livePricing.fx.source} · 24h sync` : "daily FX";
  const providerCostRows = useMemo(() => buildProviderCostRows(costs, usdInr), [costs, usdInr]);

  const planRows = useMemo(() => {
    return PLAN_ORDER.map((id) => {
      const plan = PLANS[id];
      const grant = planCreditsGrant(id);
      const snap = planUsageForCredits(grant, activeRates, costs.avgCallMinutes);
      const cogs = estimateCogs(snap, costs);
      const revenue = planPriceUsd(id);
      const profit = revenue - cogs.total;
      const marginPct = revenue > 0 ? Math.round((profit / revenue) * 100) : (cogs.total === 0 ? 0 : -100);
      const breakEven = suggestedPrice(cogs.total, markup);
      return { id, plan, grant, snap, cogs, revenue, profit, marginPct, breakEven };
    });
  }, [costs, markup, livePricing]);

  const customCogs = useMemo(() => estimateCogs(usage, costs), [usage, costs]);
  const customRetail = suggestedPrice(customCogs.total, markup);
  const customProfit = customRetail - customCogs.total;

  const maxBar = Math.max(
    1,
    ...planRows.map((r) => Math.max(r.revenue, r.cogs.total, r.breakEven)),
  );

  function loadPlanUsage(id: PlanId) {
    setUsage(planUsageForCredits(planCreditsGrant(id), activeRates, costs.avgCallMinutes));
    calculatorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  if (!loaded) {
    return <p className="text-[13px] text-text3">Loading pricing…</p>;
  }

  return (
    <>
      <PageHeader
        title="Cost, Credits & Margin"
        sub="Token/credit consumption rates + actual provider COGS + target margin calculator. Set customer subscription & regional currency prices on Subscription Plans."
      />

      <Card
        title="Provider reference costs (USD $ + Daily FX INR ₹)"
        sub={`Live daily conversion formula: 1 USD = ₹${usdInr.toFixed(2)} (${fxSourceLabel}). Both USD and INR update automatically from your unit costs & FX feed.`}
      >
        <div className="rounded-xl border border-bg4 overflow-x-auto">
          <table className="w-full text-[13px]" style={{ minWidth: 680 }}>
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wide text-text3 border-b border-bg4 bg-bg3">
                <th className="px-4 py-2.5 font-semibold">Provider</th>
                <th className="px-4 py-2.5 font-semibold">What</th>
                <th className="px-4 py-2.5 font-semibold">COGS (USD $)</th>
                <th className="px-4 py-2.5 font-semibold">COGS (INR ₹)</th>
                <th className="px-4 py-2.5 font-semibold">Note</th>
              </tr>
            </thead>
            <tbody>
              {providerCostRows.map((row) => (
                <tr key={row.provider} className="border-b border-bg4 last:border-0">
                  <td className="px-4 py-2.5 font-semibold text-text whitespace-nowrap">{row.provider}</td>
                  <td className="px-4 py-2.5 text-text2">{row.what}</td>
                  <td className="px-4 py-2.5 font-mono font-semibold text-text whitespace-nowrap">{row.usdCogs}</td>
                  <td className="px-4 py-2.5 font-mono text-text2 whitespace-nowrap">{row.inrCogs}</td>
                  <td className="px-4 py-2.5 text-text3 text-[12px]">{row.note ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[12px] text-text3 m-0">
          Avg AI call length assumed: {costs.avgCallMinutes} min. Customer sell rates: {livePricing?.creditRates?.callMinute ?? 20} CRD/call-min · {livePricing?.creditRates?.whatsappMessage ?? 1} CRD/WhatsApp · {livePricing?.creditRates?.email ?? 1} CRD/email.
        </p>
      </Card>

      <Card
        title="Live Credit Token Rates"
        sub="Changes saved here apply immediately to all credit deductions and the public calculator."
        action={
          <button
            type="button"
            onClick={saveLivePricing}
            disabled={savingPricing || !livePricing}
            className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-[12.5px] font-bold text-white border-none cursor-pointer disabled:opacity-50"
            style={{ background: "linear-gradient(135deg, var(--color-primary), var(--color-primary-light))" }}
          >
            <IconCheck size={14} /> {savingPricing ? "Saving…" : "Save credit rates"}
          </button>
        }
      >
        {!livePricing ? (
          <p className="text-[12px] text-text3 m-0">Loading live pricing config…</p>
        ) : (
          <div className="flex flex-col gap-5">
            <div>
              <p className="text-[11.5px] font-bold uppercase tracking-wider text-text3 m-0 mb-2">Credits per action</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                {(Object.keys(CREDIT_RATE_LABELS) as (keyof typeof CREDIT_RATE_LABELS)[]).map((k) => {
                  const r = CREDIT_RATE_LABELS[k];
                  const val = livePricing.creditRates[k] ?? r.credits;
                  return (
                    <label key={k} className="rounded-xl border border-bg4 bg-bg3 px-3 py-2.5 flex flex-col gap-1">
                      <span className="text-[11px] text-text3 uppercase tracking-wide">{r.label}</span>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={val}
                        onChange={(e) => {
                          const n = Math.max(0, Math.round(Number(e.target.value) || 0));
                          setLivePricing((p) => p ? { ...p, creditRates: { ...p.creditRates, [k]: n } } : p);
                        }}
                        className="form-input text-[15px] font-mono font-bold py-1 px-2"
                      />
                      <span className="text-[11px] text-text3">
                        per {r.unit}{k === "lead" ? ` (100 = ${(val * 100).toLocaleString("en-IN")} CRD)` : ""}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-bg4 bg-bg3/50 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-[12px] text-text2 m-0">
                Base USD plan prices, top-up packs, and searchable country/currency pricing overrides now live in <strong>Subscription Plans</strong>.
              </p>
              <Link
                href="/admin/plan-pricing"
                className="inline-flex items-center gap-1.5 rounded-lg border border-bg4 bg-bg2 px-3 py-1.5 text-[12px] font-bold text-text no-underline"
              >
                Open Subscription Plans →
              </Link>
            </div>
          </div>
        )}
      </Card>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Starter charge" value={usd(planPriceUsd("starter"))} sub={`/ mo · ≈ ₹${Math.round(planPriceUsd("starter") * usdInr).toLocaleString("en-IN")}`} color={PLANS.starter.color} />
        <Stat label="Growth charge" value={usd(planPriceUsd("growth"))} sub={`/ mo · ≈ ₹${Math.round(planPriceUsd("growth") * usdInr).toLocaleString("en-IN")}`} color={PLANS.growth.color} />
        <Stat label="Pro charge" value={usd(planPriceUsd("pro"))} sub={`/ mo · ≈ ₹${Math.round(planPriceUsd("pro") * usdInr).toLocaleString("en-IN")}`} color={PLANS.pro.color} />
        <Stat
          label="Target markup"
          value={`${markup}%`}
          sub="on COGS for custom quote"
          color="#10b981"
        />
      </div>

      {/* Unit costs */}
      <Card
        title="Your platform unit costs (USD $)"
        sub="Saved in this browser. Tune in USD ($) until they match real provider invoices."
        action={
          <button
            type="button"
            className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold px-3 py-1.5 rounded-lg border border-bg4 bg-bg3 text-text2 cursor-pointer"
            onClick={() => {
              setCosts({ ...DEFAULT_UNIT_COSTS });
              saveUnitCosts(DEFAULT_UNIT_COSTS);
            }}
          >
            <IconRefresh size={14} /> Reset defaults
          </button>
        }
      >
        <p className="text-[12.5px] text-text3 m-0 -mt-2">
          Defaults in canonical USD ($): Plivo ~${DEFAULT_UNIT_COSTS.plivoMinuteUSD.toFixed(4)}/min · ElevenLabs ~$0.08/min · Meta WA blend ~${DEFAULT_UNIT_COSTS.whatsappUSD.toFixed(4)}/msg.
        </p>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          <CostField label="Plivo minute" hint="$ / min telephony" value={costs.plivoMinuteUSD} step={0.001} onChange={(n) => patchCosts({ plivoMinuteUSD: n, callMinuteUSD: n + costs.elevenLabsMinuteUSD })} />
          <CostField label="ElevenLabs minute" hint="$ / min voice AI" value={costs.elevenLabsMinuteUSD} step={0.005} onChange={(n) => patchCosts({ elevenLabsMinuteUSD: n, callMinuteUSD: costs.plivoMinuteUSD + n })} />
          <CostField label="Call minute (total)" hint="Plivo + ElevenLabs" value={costs.callMinuteUSD} step={0.001} onChange={(n) => patchCosts({ callMinuteUSD: n })} />
          <CostField label="Avg call length" hint="minutes per AI call" value={costs.avgCallMinutes} onChange={(n) => patchCosts({ avgCallMinutes: n })} step={0.5} />
          <CostField label="WA marketing" hint="$ / msg (Meta)" value={costs.whatsappMarketingUSD} step={0.001} onChange={(n) => patchCosts({ whatsappMarketingUSD: n })} />
          <CostField label="WA utility" hint="$ / msg (Meta)" value={costs.whatsappUtilityUSD} step={0.001} onChange={(n) => patchCosts({ whatsappUtilityUSD: n })} />
          <CostField label="WhatsApp blend" hint="$ / msg used in COGS" value={costs.whatsappUSD} step={0.001} onChange={(n) => patchCosts({ whatsappUSD: n })} />
          <CostField label="Lead scrape" hint="$ / lead (Apify)" value={costs.leadUSD} step={0.001} onChange={(n) => patchCosts({ leadUSD: n })} />
          {!SMS_COMING_SOON && (
            <CostField label="SMS" hint="$ / SMS" value={costs.smsUSD} step={0.001} onChange={(n) => patchCosts({ smsUSD: n })} />
          )}
          <CostField label="Email" hint="$ / email" value={costs.emailUSD} step={0.001} onChange={(n) => patchCosts({ emailUSD: n })} />
          <CostField label="Assistant AI" hint="$ / 1,000 tokens" value={costs.assistantPer1kUSD} step={0.001} onChange={(n) => patchCosts({ assistantPer1kUSD: n })} />
        </div>
      </Card>

      {/* Plan economics chart */}
      <Card
        title="Plan economics (at full credit allowance)"
        sub="Revenue = live base USD plan charge. COGS = estimated provider cost when a customer uses 100% of their monthly CRD grant."
      >
        <div className="flex flex-col gap-5">
          {planRows.map(({ id, plan, grant, snap, cogs, revenue, profit, marginPct, breakEven }) => {
            const revW = `${(revenue / maxBar) * 100}%`;
            const costW = `${(cogs.total / maxBar) * 100}%`;
            const sugW = `${(breakEven / maxBar) * 100}%`;
            const healthy = profit >= 0;
            return (
              <div key={id} className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md text-[12px] font-bold" style={{ background: `${plan.color}1f`, color: plan.color }}>{plan.name}</span>
                    <span className="text-[12px] text-text3">
                      Charge {usd(revenue)}/mo · COGS ~{usd(cogs.total)} ·{" "}
                      <span style={{ color: healthy ? "#10b981" : "#ef4444", fontWeight: 700 }}>
                        {healthy ? "+" : ""}{usd(profit)} ({marginPct}%)
                      </span>
                    </span>
                  </div>
                  <button
                    type="button"
                    className="text-[11.5px] font-semibold bg-transparent border-none cursor-pointer"
                    style={{ color: "#f59e0b" }}
                    onClick={() => loadPlanUsage(id)}
                  >
                    Load in calculator →
                  </button>
                </div>
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-2 text-[11px] text-text3">
                    <span className="w-16 shrink-0">Charge</span>
                    <div className="flex-1 h-3 rounded-full bg-bg4 overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: revW, background: plan.color, minWidth: revenue > 0 ? 4 : 0 }} />
                    </div>
                    <span className="w-[72px] text-right font-mono text-text2">{usd(revenue)}</span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-text3">
                    <span className="w-16 shrink-0">COGS</span>
                    <div className="flex-1 h-3 rounded-full bg-bg4 overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: costW, background: "#ef4444", minWidth: cogs.total > 0 ? 4 : 0 }} />
                    </div>
                    <span className="w-[72px] text-right font-mono text-text2">{usd(cogs.total)}</span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-text3">
                    <span className="w-16 shrink-0">{markup}% markup</span>
                    <div className="flex-1 h-3 rounded-full bg-bg4 overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: sugW, background: "#10b981", minWidth: breakEven > 0 ? 4 : 0 }} />
                    </div>
                    <span className="w-[72px] text-right font-mono text-text2">{usd(breakEven)}</span>
                  </div>
                </div>
                <p className="text-[11px] text-text3 m-0">
                  {grant.toLocaleString("en-IN")} CRD monthly grant · ~{creditsForSnapshot(snap, activeRates, costs.avgCallMinutes).toLocaleString("en-IN")} CRD balanced mix ({snap.calls} calls · {snap.whatsapp} WA · {snap.leads} leads)
                </p>
              </div>
            );
          })}
        </div>
        <p className="text-[12px] text-text3 m-0 mt-2">
          Green bar = suggested price at your markup if you priced purely on COGS. If Charge (plan price) is below COGS, raise the plan price or lower limits / costs.
        </p>
      </Card>

      {/* Interactive calculator */}
      <div ref={calculatorRef} className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card title="Usage scenario" sub="Drag to model a customer. Then see what you should charge.">
          <div className="flex flex-col gap-3.5">
            <UsageSlider label="Leads scraped" value={usage.leads} max={5000} step={50} unit="leads" onChange={(n) => setUsage((u) => ({ ...u, leads: n }))} />
            <UsageSlider label="WhatsApp messages" value={usage.whatsapp} max={10000} step={100} unit="msgs" onChange={(n) => setUsage((u) => ({ ...u, whatsapp: n }))} />
            {!SMS_COMING_SOON && (
              <UsageSlider label="SMS" value={usage.sms} max={5000} step={50} unit="SMS" onChange={(n) => setUsage((u) => ({ ...u, sms: n }))} />
            )}
            <UsageSlider label="AI calls" value={usage.calls} max={500} step={5} unit="calls" onChange={(n) => setUsage((u) => ({ ...u, calls: n }))} />
            <UsageSlider label="Emails" value={usage.emails} max={25000} step={500} unit="emails" onChange={(n) => setUsage((u) => ({ ...u, emails: n }))} />
            <UsageSlider label="Assistant tokens" value={usage.assistantTokens} max={2_000_000} step={10000} unit="tok" onChange={(n) => setUsage((u) => ({ ...u, assistantTokens: n }))} />
            <div>
              <div className="flex justify-between text-[12.5px] font-semibold mb-1.5">
                <span className="text-text2">Target profit markup</span>
                <span style={{ color: "#10b981" }}>{markup}%</span>
              </div>
              <input
                type="range"
                min={10}
                max={300}
                step={10}
                value={markup}
                onChange={(e) => setMarkup(Number(e.target.value))}
                className="w-full"
                style={{ accentColor: "#10b981" }}
              />
            </div>
          </div>
        </Card>

        <Card title="What to charge" sub="COGS for this scenario + your markup (USD $)">
          <div className="flex flex-col gap-2 text-[13px] border-b border-bg4 pb-3 mb-3">
            {[
              { label: `Leads × $${costs.leadUSD}`, value: customCogs.leads },
              { label: `WhatsApp × $${costs.whatsappUSD}`, value: customCogs.whatsapp },
              ...(!SMS_COMING_SOON ? [{ label: `SMS × $${costs.smsUSD}`, value: customCogs.sms }] : []),
              { label: `Calls (${usage.calls} × ${costs.avgCallMinutes} min × $${costs.callMinuteUSD})`, value: customCogs.calls },
              { label: `Emails × $${costs.emailUSD}`, value: customCogs.emails },
              { label: `Assistant × $${costs.assistantPer1kUSD}/1k`, value: customCogs.assistant },
            ].map((row) => (
              <div key={row.label} className="flex justify-between gap-3">
                <span className="text-text3 truncate">{row.label}</span>
                <span className="font-semibold text-text shrink-0">{usd(row.value)}</span>
              </div>
            ))}
            <div className="flex justify-between gap-3 pt-1 font-bold text-text">
              <span>Total COGS</span>
              <span>{usd(customCogs.total)}</span>
            </div>
          </div>

          <div className="flex items-end justify-between gap-3 mb-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wide text-text3 m-0 flex items-center gap-1">
                <IconCalculator size={13} /> Suggested subscription
              </p>
              <p className="text-[28px] font-extrabold m-0" style={{ color: "var(--color-primary)" }}>
                {usd(customRetail)}<span className="text-[14px] font-semibold text-text3">/mo</span>
              </p>
            </div>
            <div className="text-right">
              <p className="text-[11px] font-bold uppercase tracking-wide m-0" style={{ color: "#10b981" }}>
                <IconTrendingUp size={13} className="inline" /> Your margin
              </p>
              <p className="text-[20px] font-extrabold m-0" style={{ color: "#10b981" }}>+{usd(customProfit)}</p>
            </div>
          </div>

          <div className="rounded-xl px-3.5 py-3 text-[12.5px] leading-relaxed" style={{ background: "rgba(16,185,129,0.06)", border: "1px solid rgba(16,185,129,0.18)", color: "var(--color-text2)" }}>
            Charge about <strong>{usd(customRetail)}</strong> for this usage. That covers ~{usd(customCogs.total)} of provider cost and leaves <strong>{usd(customProfit)}</strong> ({markup}% markup). Closest plan today:{" "}
            <strong>
              {(() => {
                const paid = PLAN_ORDER.filter((id) => planPriceUsd(id) > 0);
                const nearest = paid.reduce((a, b) =>
                  Math.abs(planPriceUsd(a) - customRetail) <= Math.abs(planPriceUsd(b) - customRetail) ? a : b
                );
                return `${PLANS[nearest].name} (${usd(planPriceUsd(nearest))})`;
              })()}
            </strong>
            .
          </div>
        </Card>
      </div>
    </>
  );
}
