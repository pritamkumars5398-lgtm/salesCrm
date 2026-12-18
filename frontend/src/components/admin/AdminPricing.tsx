"use client";
import { crmFetch } from "@/lib/api/client";
import { useAppStore } from "@/store/useAppStore";
import { useEffect, useMemo, useState } from "react";
import { IconCalculator, IconCheck, IconPlus, IconRefresh, IconTrash, IconTrendingUp } from "@tabler/icons-react";
import { PLANS, type PlanId } from "@/lib/plans";
import { SMS_COMING_SOON } from "@/lib/constants/coming-soon";
import { Card, PageHeader, Stat, inr } from "./ui";
import {
  DEFAULT_UNIT_COSTS,
  estimateCogs,
  estimateCredits,
  loadUnitCosts,
  saveUnitCosts,
  suggestedPrice,
  type UnitCosts,
  type UsageSnapshot,
} from "@/lib/platform-costs";
import { CREDIT_RATE_LABELS, PROVIDER_COGS_INR } from "@/lib/credits";

/** Locked-in India reference COGS — informational for admins (defaults for the calculator). */
const PROVIDER_COST_ROWS: { provider: string; what: string; cogs: string; note?: string }[] = [
  { provider: "Plivo", what: "Domestic voice", cogs: `₹${PROVIDER_COGS_INR.plivoPerMinute.toFixed(2)} / min`, note: "India list · 30s pulse" },
  { provider: "ElevenLabs Agents", what: "Voice AI", cogs: `~$${0.08}/min ≈ ₹${PROVIDER_COGS_INR.elevenLabsPerMinute.toFixed(2)}`, note: "USD≈₹85" },
  { provider: "Call total", what: "Plivo + ElevenLabs", cogs: `₹${PROVIDER_COGS_INR.callMinute.toFixed(2)} / min`, note: "Used for call COGS" },
  { provider: "Meta WhatsApp", what: "Marketing / utility", cogs: `₹${PROVIDER_COGS_INR.whatsappMarketing.toFixed(2)} / ₹${PROVIDER_COGS_INR.whatsappUtility.toFixed(2)} per msg`, note: "India Cloud API" },
  { provider: "WA blend (outreach)", what: "~70% marketing", cogs: `₹${PROVIDER_COGS_INR.whatsappBlend.toFixed(2)} / msg`, note: "Default WA COGS" },
  { provider: "Email", what: "SMTP / Resend", cogs: `₹${PROVIDER_COGS_INR.email.toFixed(2)}`, note: "Per email" },
  { provider: "SMS", what: "India aggregators", cogs: `₹${PROVIDER_COGS_INR.sms.toFixed(2)}`, note: "Per SMS" },
  { provider: "Leads", what: "Apify / import", cogs: `₹${PROVIDER_COGS_INR.lead.toFixed(2)}`, note: "Per lead" },
  { provider: "AI assistant", what: "LLM tokens", cogs: `₹${PROVIDER_COGS_INR.assistantPer1k.toFixed(2)} / 1k tokens`, note: "Groq / cheap models" },
];

const PLAN_ORDER: PlanId[] = ["free", "starter", "growth", "pro"];

/** For unlimited plan limits, assume this much usage when estimating COGS. */
const UNLIMITED_ASSUME: UsageSnapshot = {
  leads: 5000,
  whatsapp: 5000,
  sms: 2000,
  calls: 500,
  emails: 5000,
  assistantTokens: 2_000_000,
};

function planUsageAtCap(planId: PlanId): UsageSnapshot {
  const L = PLANS[planId].limits;
  const u = (n: number, fallback: number) => (n === -1 ? fallback : Math.max(0, n));
  return {
    leads: u(L.leadsPerMonth, UNLIMITED_ASSUME.leads),
    whatsapp: u(L.messagesPerMonth, UNLIMITED_ASSUME.whatsapp),
    sms: u(L.smsPerMonth, UNLIMITED_ASSUME.sms),
    calls: u(L.callsPerMonth, UNLIMITED_ASSUME.calls),
    emails: u(L.emailsPerMonth, UNLIMITED_ASSUME.emails),
    assistantTokens: u(L.assistantTokensPerMonth, UNLIMITED_ASSUME.assistantTokens),
  };
}

function fmtLimit(n: number) {
  return n === -1 ? "∞" : n.toLocaleString("en-IN");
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
    creditRates: Record<keyof typeof CREDIT_RATE_LABELS, number>;
    plans: Record<PlanId, { name: string; priceINR: number; creditsPerMonth: number }>;
    topUpPacks: { id: string; units: number; priceINR: number }[];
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

  const planRows = useMemo(() => {
    return PLAN_ORDER.map((id) => {
      const plan = PLANS[id];
      const snap = planUsageAtCap(id);
      const cogs = estimateCogs(snap, costs);
      const revenue = plan.priceINR;
      const profit = revenue - cogs.total;
      const marginPct = revenue > 0 ? Math.round((profit / revenue) * 100) : (cogs.total === 0 ? 0 : -100);
      const breakEven = suggestedPrice(cogs.total, markup);
      return { id, plan, snap, cogs, revenue, profit, marginPct, breakEven };
    });
  }, [costs, markup]);

  const customCogs = useMemo(() => estimateCogs(usage, costs), [usage, costs]);
  const customRetail = suggestedPrice(customCogs.total, markup);
  const customProfit = customRetail - customCogs.total;

  const maxBar = Math.max(
    1,
    ...planRows.map((r) => Math.max(r.revenue, r.cogs.total, r.breakEven)),
  );

  function loadPlanUsage(id: PlanId) {
    setUsage(planUsageAtCap(id));
  }

  if (!loaded) {
    return <p className="text-[13px] text-text3">Loading pricing…</p>;
  }

  return (
    <>
      <PageHeader
        title="Pricing calculator"
        sub="Provider COGS → credit rates → plan economics. Defaults match Plivo India, ElevenLabs Agents, Meta WA India."
      />

      <Card
        title="Provider costs locked in (India)"
        sub="Reference COGS from public list prices. Calculator defaults use these — edit fields below if your invoices differ."
      >
        <div className="rounded-xl border border-bg4 overflow-x-auto">
          <table className="w-full text-[13px]" style={{ minWidth: 640 }}>
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wide text-text3 border-b border-bg4 bg-bg3">
                <th className="px-4 py-2.5 font-semibold">Provider</th>
                <th className="px-4 py-2.5 font-semibold">What</th>
                <th className="px-4 py-2.5 font-semibold">Our COGS</th>
                <th className="px-4 py-2.5 font-semibold">Note</th>
              </tr>
            </thead>
            <tbody>
              {PROVIDER_COST_ROWS.map((row) => (
                <tr key={row.provider} className="border-b border-bg4 last:border-0">
                  <td className="px-4 py-2.5 font-semibold text-text whitespace-nowrap">{row.provider}</td>
                  <td className="px-4 py-2.5 text-text2">{row.what}</td>
                  <td className="px-4 py-2.5 font-mono font-semibold text-text whitespace-nowrap">{row.cogs}</td>
                  <td className="px-4 py-2.5 text-text3 text-[12px]">{row.note ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[12px] text-text3 m-0">
          Avg AI call length assumed: {PROVIDER_COGS_INR.avgCallMinutes} min. Customer sell rates: 20 credits/call-min · 1/WhatsApp · 1/email.
        </p>
      </Card>

      <Card
        title="Live Credit Rates, Plans & Packs (Customer-facing)"
        sub="Changes saved here apply immediately to all users, credit deductions, /plans, and the public calculator."
        action={
          <button
            type="button"
            onClick={saveLivePricing}
            disabled={savingPricing || !livePricing}
            className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-[12.5px] font-bold text-white border-none cursor-pointer disabled:opacity-50"
            style={{ background: "linear-gradient(135deg, var(--color-primary), var(--color-primary-light))" }}
          >
            <IconCheck size={14} /> {savingPricing ? "Saving…" : "Save live pricing"}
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

            <div>
              <p className="text-[11.5px] font-bold uppercase tracking-wider text-text3 m-0 mb-2">Plans (monthly credits & price)</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {PLAN_ORDER.map((id) => {
                  const p = livePricing.plans[id];
                  return (
                    <div key={id} className="rounded-xl border border-bg4 bg-bg3 p-3 flex flex-col gap-2">
                      <span className="text-[12.5px] font-bold text-text">{p.name}</span>
                      <label className="flex flex-col gap-0.5 text-[11px] text-text3">
                        Price (₹ / month)
                        <input
                          type="number"
                          min={0}
                          value={p.priceINR}
                          onChange={(e) => {
                            const n = Math.max(0, Math.round(Number(e.target.value) || 0));
                            setLivePricing((prev) => prev ? { ...prev, plans: { ...prev.plans, [id]: { ...p, priceINR: n } } } : prev);
                          }}
                          className="form-input text-[13px] font-mono py-1 px-2"
                        />
                      </label>
                      <label className="flex flex-col gap-0.5 text-[11px] text-text3">
                        Credits / month
                        <input
                          type="number"
                          min={0}
                          step={50}
                          value={p.creditsPerMonth}
                          onChange={(e) => {
                            const n = Math.max(0, Math.round(Number(e.target.value) || 0));
                            setLivePricing((prev) => prev ? { ...prev, plans: { ...prev.plans, [id]: { ...p, creditsPerMonth: n } } } : prev);
                          }}
                          className="form-input text-[13px] font-mono py-1 px-2"
                        />
                      </label>
                    </div>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-[11.5px] font-bold uppercase tracking-wider text-text3 m-0">Credit Top-Up Packs (e.g. ₹100 → 1,000 credits)</p>
                <button
                  type="button"
                  onClick={() => setLivePricing((prev) => prev ? {
                    ...prev,
                    topUpPacks: [...prev.topUpPacks, { id: `credits-${Date.now().toString().slice(-4)}`, units: 1000, priceINR: 100 }],
                  } : prev)}
                  className="inline-flex items-center gap-1 rounded-md border border-bg4 bg-bg3 px-2.5 py-1 text-[11.5px] font-semibold text-text2 cursor-pointer"
                >
                  <IconPlus size={13} /> Add pack
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {livePricing.topUpPacks.map((pack, idx) => (
                  <div key={pack.id} className="rounded-xl border border-bg4 bg-bg3 p-3 flex items-center gap-2">
                    <label className="flex-1 flex flex-col gap-0.5 text-[11px] text-text3">
                      Credits
                      <input
                        type="number"
                        min={1}
                        value={pack.units}
                        onChange={(e) => {
                          const n = Math.max(1, Math.round(Number(e.target.value) || 1));
                          setLivePricing((prev) => prev ? {
                            ...prev,
                            topUpPacks: prev.topUpPacks.map((x, i) => (i === idx ? { ...x, units: n } : x)),
                          } : prev);
                        }}
                        className="form-input text-[12.5px] font-mono py-1 px-2"
                      />
                    </label>
                    <label className="flex-1 flex flex-col gap-0.5 text-[11px] text-text3">
                      Price (₹)
                      <input
                        type="number"
                        min={1}
                        value={pack.priceINR}
                        onChange={(e) => {
                          const n = Math.max(1, Math.round(Number(e.target.value) || 1));
                          setLivePricing((prev) => prev ? {
                            ...prev,
                            topUpPacks: prev.topUpPacks.map((x, i) => (i === idx ? { ...x, priceINR: n } : x)),
                          } : prev);
                        }}
                        className="form-input text-[12.5px] font-mono py-1 px-2"
                      />
                    </label>
                    {livePricing.topUpPacks.length > 1 && (
                      <button
                        type="button"
                        title="Remove pack"
                        onClick={() => setLivePricing((prev) => prev ? {
                          ...prev,
                          topUpPacks: prev.topUpPacks.filter((_, i) => i !== idx),
                        } : prev)}
                        className="mt-4 p-1.5 rounded-md border border-bg4 bg-bg2 text-red-400 cursor-pointer"
                      >
                        <IconTrash size={13} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Card>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Starter charge" value={inr(PLANS.starter.priceINR)} sub="/ month" color={PLANS.starter.color} />
        <Stat label="Growth charge" value={inr(PLANS.growth.priceINR)} sub="/ month" color={PLANS.growth.color} />
        <Stat label="Pro charge" value={inr(PLANS.pro.priceINR)} sub="/ month" color={PLANS.pro.color} />
        <Stat
          label="Target markup"
          value={`${markup}%`}
          sub="on COGS for custom quote"
          color="#10b981"
        />
      </div>

      {/* Unit costs */}
      <Card
        title="Your platform unit costs (INR)"
        sub="Saved in this browser. Tune until they match real invoices."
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
          Defaults from public lists: Plivo India ₹0.38/min · ElevenLabs Agents ~$0.08/min · Meta WA India marketing ₹0.78 / utility ₹0.12.
          Sell credits at ~₹1 each (20 / call minute, 1 / WhatsApp, 1 / email).
        </p>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          <CostField label="Plivo minute" hint="₹ / min telephony" value={costs.plivoMinuteINR} onChange={(n) => patchCosts({ plivoMinuteINR: n, callMinuteINR: n + costs.elevenLabsMinuteINR })} />
          <CostField label="ElevenLabs minute" hint="₹ / min voice AI" value={costs.elevenLabsMinuteINR} onChange={(n) => patchCosts({ elevenLabsMinuteINR: n, callMinuteINR: costs.plivoMinuteINR + n })} />
          <CostField label="Call minute (total)" hint="Plivo + ElevenLabs" value={costs.callMinuteINR} onChange={(n) => patchCosts({ callMinuteINR: n })} />
          <CostField label="Avg call length" hint="minutes per AI call" value={costs.avgCallMinutes} onChange={(n) => patchCosts({ avgCallMinutes: n })} step={0.5} />
          <CostField label="WA marketing" hint="₹ / msg (Meta)" value={costs.whatsappMarketingINR} onChange={(n) => patchCosts({ whatsappMarketingINR: n })} />
          <CostField label="WA utility" hint="₹ / msg (Meta)" value={costs.whatsappUtilityINR} onChange={(n) => patchCosts({ whatsappUtilityINR: n })} />
          <CostField label="WhatsApp blend" hint="₹ / msg used in COGS" value={costs.whatsappINR} onChange={(n) => patchCosts({ whatsappINR: n })} />
          <CostField label="Lead scrape" hint="₹ / lead (Apify)" value={costs.leadINR} onChange={(n) => patchCosts({ leadINR: n })} />
          {!SMS_COMING_SOON && (
            <CostField label="SMS" hint="₹ / SMS" value={costs.smsINR} onChange={(n) => patchCosts({ smsINR: n })} />
          )}
          <CostField label="Email" hint="₹ / email" value={costs.emailINR} onChange={(n) => patchCosts({ emailINR: n })} />
          <CostField label="Assistant AI" hint="₹ / 1,000 tokens" value={costs.assistantPer1kINR} onChange={(n) => patchCosts({ assistantPer1kINR: n })} />
        </div>
      </Card>

      {/* Plan economics chart */}
      <Card
        title="Plan economics (at full monthly allowance)"
        sub="Revenue = what you charge. COGS = estimated provider cost if the customer uses the whole plan. Unlimited features use assumed caps shown in the table."
      >
        <div className="flex flex-col gap-5">
          {planRows.map(({ id, plan, cogs, revenue, profit, marginPct, breakEven, snap }) => {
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
                      Charge {inr(revenue)}/mo · COGS ~{inr(cogs.total)} ·{" "}
                      <span style={{ color: healthy ? "#10b981" : "#ef4444", fontWeight: 700 }}>
                        {healthy ? "+" : ""}{inr(profit)} ({marginPct}%)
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
                    <span className="w-[72px] text-right font-mono text-text2">{inr(revenue)}</span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-text3">
                    <span className="w-16 shrink-0">COGS</span>
                    <div className="flex-1 h-3 rounded-full bg-bg4 overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: costW, background: "#ef4444", minWidth: cogs.total > 0 ? 4 : 0 }} />
                    </div>
                    <span className="w-[72px] text-right font-mono text-text2">{inr(cogs.total)}</span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-text3">
                    <span className="w-16 shrink-0">{markup}% markup</span>
                    <div className="flex-1 h-3 rounded-full bg-bg4 overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: sugW, background: "#10b981", minWidth: breakEven > 0 ? 4 : 0 }} />
                    </div>
                    <span className="w-[72px] text-right font-mono text-text2">{inr(breakEven)}</span>
                  </div>
                </div>
                <p className="text-[11px] text-text3 m-0">
                  {PLANS[id].creditsPerMonth.toLocaleString("en-IN")} credits/mo grant · ~{estimateCredits(snap).toLocaleString("en-IN")} credits if they use the full mix · Cap: {fmtLimit(PLANS[id].limits.leadsPerMonth)} leads · {fmtLimit(PLANS[id].limits.messagesPerMonth)} WA · {fmtLimit(PLANS[id].limits.callsPerMonth)} calls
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
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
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

        <Card title="What to charge" sub="COGS for this scenario + your markup">
          <div className="flex flex-col gap-2 text-[13px] border-b border-bg4 pb-3 mb-3">
            {[
              { label: `Leads × ₹${costs.leadINR}`, value: customCogs.leads },
              { label: `WhatsApp × ₹${costs.whatsappINR}`, value: customCogs.whatsapp },
              ...(!SMS_COMING_SOON ? [{ label: `SMS × ₹${costs.smsINR}`, value: customCogs.sms }] : []),
              { label: `Calls (${usage.calls} × ${costs.avgCallMinutes} min × ₹${costs.callMinuteINR})`, value: customCogs.calls },
              { label: `Emails × ₹${costs.emailINR}`, value: customCogs.emails },
              { label: `Assistant × ₹${costs.assistantPer1kINR}/1k`, value: customCogs.assistant },
            ].map((row) => (
              <div key={row.label} className="flex justify-between gap-3">
                <span className="text-text3 truncate">{row.label}</span>
                <span className="font-semibold text-text shrink-0">{inr(row.value)}</span>
              </div>
            ))}
            <div className="flex justify-between gap-3 pt-1 font-bold text-text">
              <span>Total COGS</span>
              <span>{inr(customCogs.total)}</span>
            </div>
          </div>

          <div className="flex items-end justify-between gap-3 mb-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wide text-text3 m-0 flex items-center gap-1">
                <IconCalculator size={13} /> Suggested subscription
              </p>
              <p className="text-[28px] font-extrabold m-0" style={{ color: "var(--color-primary)" }}>
                {inr(customRetail)}<span className="text-[14px] font-semibold text-text3">/mo</span>
              </p>
            </div>
            <div className="text-right">
              <p className="text-[11px] font-bold uppercase tracking-wide m-0" style={{ color: "#10b981" }}>
                <IconTrendingUp size={13} className="inline" /> Your margin
              </p>
              <p className="text-[20px] font-extrabold m-0" style={{ color: "#10b981" }}>+{inr(customProfit)}</p>
            </div>
          </div>

          <div className="rounded-xl px-3.5 py-3 text-[12.5px] leading-relaxed" style={{ background: "rgba(16,185,129,0.06)", border: "1px solid rgba(16,185,129,0.18)", color: "var(--color-text2)" }}>
            Charge about <strong>{inr(customRetail)}</strong> for this usage. That covers ~{inr(customCogs.total)} of provider cost and leaves <strong>{inr(customProfit)}</strong> ({markup}% markup). Closest plan today:{" "}
            <strong>
              {(() => {
                const paid = PLAN_ORDER.filter((id) => PLANS[id].priceINR > 0);
                const nearest = paid.reduce((a, b) =>
                  Math.abs(PLANS[a].priceINR - customRetail) <= Math.abs(PLANS[b].priceINR - customRetail) ? a : b
                );
                return `${PLANS[nearest].name} (${inr(PLANS[nearest].priceINR)})`;
              })()}
            </strong>
            .
          </div>
        </Card>
      </div>
    </>
  );
}
