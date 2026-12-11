"use client";
import { useEffect, useMemo, useState } from "react";
import { IconCalculator, IconRefresh, IconTrendingUp } from "@tabler/icons-react";
import { PLANS, type PlanId } from "@/lib/plans";
import { SMS_COMING_SOON } from "@/lib/constants/coming-soon";
import { Card, PageHeader, Stat, inr } from "./ui";
import {
  DEFAULT_UNIT_COSTS,
  estimateCogs,
  loadUnitCosts,
  saveUnitCosts,
  suggestedPrice,
  type UnitCosts,
  type UsageSnapshot,
} from "@/lib/platform-costs";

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
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setCosts(loadUnitCosts());
    setLoaded(true);
  }, []);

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
        sub="Unit costs → plan economics → what to charge. Edit costs to match Plivo, ElevenLabs, Meta, Apify."
      />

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
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          <CostField label="Lead scrape" hint="₹ / lead (Apify)" value={costs.leadINR} onChange={(n) => patchCosts({ leadINR: n })} />
          <CostField label="WhatsApp" hint="₹ / message" value={costs.whatsappINR} onChange={(n) => patchCosts({ whatsappINR: n })} />
          {!SMS_COMING_SOON && (
            <CostField label="SMS" hint="₹ / SMS" value={costs.smsINR} onChange={(n) => patchCosts({ smsINR: n })} />
          )}
          <CostField label="Call minute" hint="₹ / min (Plivo + ElevenLabs)" value={costs.callMinuteINR} onChange={(n) => patchCosts({ callMinuteINR: n })} />
          <CostField label="Avg call length" hint="minutes per AI call" value={costs.avgCallMinutes} onChange={(n) => patchCosts({ avgCallMinutes: n })} step={0.5} />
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
                  Cap used: {fmtLimit(PLANS[id].limits.leadsPerMonth)} leads · {fmtLimit(PLANS[id].limits.messagesPerMonth)} WA · {fmtLimit(PLANS[id].limits.callsPerMonth)} calls
                  {PLANS[id].limits.messagesPerMonth === -1 || PLANS[id].limits.emailsPerMonth === -1 || PLANS[id].limits.assistantTokensPerMonth === -1
                    ? ` · assumed ${snap.whatsapp.toLocaleString("en-IN")} WA / ${snap.emails.toLocaleString("en-IN")} emails / ${(snap.assistantTokens / 1000).toLocaleString("en-IN")}k tokens for ∞`
                    : ""}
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
