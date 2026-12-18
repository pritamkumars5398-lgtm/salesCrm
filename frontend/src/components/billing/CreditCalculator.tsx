"use client";
import { useEffect, useMemo, useState } from "react";
import { IconCalculator, IconPhone, IconBrandWhatsapp, IconUsers, IconMail, IconSparkles } from "@tabler/icons-react";
import { CREDIT_RATES, type CreditAction } from "@/lib/credits";
import { PLANS, type PlanId } from "@/lib/plans";
import {
  clearPreferredCurrency,
  CURRENCY_CHANGED_EVENT,
  fetchPricingConfigSmart,
  formatMoney,
  getSavedCurrency,
  setPreferredCurrency,
} from "@/lib/i18n/currency";

export interface ResolvedPricingPayload {
  baseCurrency: "USD";
  displayCurrency: string;
  source: "override" | "converted" | "base";
  creditRates: Record<CreditAction, number>;
  plans: Record<PlanId, { name: string; price: number; priceUSD: number; currency: string; creditsPerMonth: number }>;
  topUpPacks: { id: string; units: number; price: number; priceUSD: number; currency: string }[];
  availableCurrencies: string[];
}

export interface PricingConfigPayload {
  creditRates: Record<CreditAction, number>;
  plans: Record<PlanId, { name: string; priceINR?: number; priceUSD?: number; creditsPerMonth: number }>;
  topUpPacks: { id: string; units: number; priceINR?: number; priceUSD?: number }[];
  resolved?: ResolvedPricingPayload;
}

export const SERVICE_COLORS = {
  calls: "#f5a623",
  whatsapp: "#22c97a",
  leads: "#6366f1",
  email: "#38bdf8",
  sms: "#a855f7",
  assistant: "#ec4899",
} as const;

const DEFAULT_CONFIG: PricingConfigPayload = {
  creditRates: { ...CREDIT_RATES },
  plans: {
    free: { name: PLANS.free.name, priceUSD: 0, priceINR: PLANS.free.priceINR, creditsPerMonth: PLANS.free.creditsPerMonth },
    starter: { name: PLANS.starter.name, priceUSD: 12, priceINR: PLANS.starter.priceINR, creditsPerMonth: PLANS.starter.creditsPerMonth },
    growth: { name: PLANS.growth.name, priceUSD: 29, priceINR: PLANS.growth.priceINR, creditsPerMonth: PLANS.growth.creditsPerMonth },
    pro: { name: PLANS.pro.name, priceUSD: 59, priceINR: PLANS.pro.priceINR, creditsPerMonth: PLANS.pro.creditsPerMonth },
  },
  topUpPacks: [
    { id: "credits-500", units: 500, priceUSD: 6, priceINR: 499 },
    { id: "credits-2000", units: 2000, priceUSD: 21, priceINR: 1799 },
    { id: "credits-10000", units: 10000, priceUSD: 95, priceINR: 7999 },
  ],
};

const MAX_CUSTOM_INPUT = 1_000_000;

function nonNegInt(raw: string): number {
  if (!raw.trim()) return 0;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.min(MAX_CUSTOM_INPUT, Math.max(0, Math.round(n))) : 0;
}

export default function CreditCalculator({
  config: externalConfig,
  resolved: externalResolved,
  compact = false,
}: {
  config?: PricingConfigPayload | null;
  resolved?: ResolvedPricingPayload | null;
  compact?: boolean;
}) {
  const [config, setConfig] = useState<PricingConfigPayload>(externalConfig || DEFAULT_CONFIG);
  const [resolved, setResolved] = useState<ResolvedPricingPayload | null>(externalResolved || externalConfig?.resolved || null);
  const [currency, setCurrency] = useState<string>(() => getSavedCurrency() || "");
  const [callMins, setCallMins] = useState(10);
  const [waMsgs, setWaMsgs] = useState(50);
  const [leads, setLeads] = useState(100);
  const [emails, setEmails] = useState(50);
  const [assistant1k, setAssistant1k] = useState(5);

  useEffect(() => {
    const onChange = (e: Event) => {
      const next = (e as CustomEvent<string>).detail;
      setCurrency(typeof next === "string" ? next : "");
    };
    window.addEventListener(CURRENCY_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(CURRENCY_CHANGED_EVENT, onChange);
  }, []);

  useEffect(() => {
    if (externalResolved) {
      setResolved(externalResolved);
      return;
    }
    if (externalConfig) {
      setConfig(externalConfig);
      if (externalConfig.resolved) setResolved(externalConfig.resolved);
      return;
    }
    fetchPricingConfigSmart(currency || null)
      .then((d) => {
        if (d?.creditRates) setConfig(d);
        if (d?.resolved) setResolved(d.resolved);
      })
      .catch(() => {});
  }, [externalConfig, externalResolved, currency]);

  const activeCurrency = resolved?.displayCurrency || "USD";
  const r = resolved?.creditRates ?? config.creditRates;

  const breakdown = useMemo(() => {
    const callsCr = Math.max(0, callMins) * (r.callMinute ?? 20);
    const waCr = Math.max(0, waMsgs) * (r.whatsappMessage ?? 1);
    const leadsCr = Math.max(0, leads) * (r.lead ?? 2);
    const emailCr = Math.max(0, emails) * (r.email ?? 1);
    const assistantCr = Math.max(0, assistant1k) * (r.assistant1k ?? 1);
    const total = callsCr + waCr + leadsCr + emailCr + assistantCr;
    return { callsCr, waCr, leadsCr, emailCr, assistantCr, total };
  }, [callMins, waMsgs, leads, emails, assistant1k, r]);

  const recommendedPlan = useMemo(() => {
    const order: PlanId[] = ["free", "starter", "growth", "pro"];
    for (const id of order) {
      const rp = resolved?.plans?.[id];
      const p = rp ?? config.plans[id];
      if (p && p.creditsPerMonth >= breakdown.total) {
        return {
          id,
          name: p.name,
          creditsPerMonth: p.creditsPerMonth,
          price: rp ? rp.price : (p.priceUSD ?? 0),
          currency: rp ? rp.currency : "USD",
        };
      }
    }
    const rp = resolved?.plans?.pro;
    const p = rp ?? config.plans.pro;
    return {
      id: "pro" as PlanId,
      name: p.name,
      creditsPerMonth: p.creditsPerMonth,
      price: rp ? rp.price : (p.priceUSD ?? 0),
      currency: rp ? rp.currency : "USD",
    };
  }, [config.plans, resolved?.plans, breakdown.total]);

  const recommendedPack = useMemo(() => {
    const list = resolved?.topUpPacks?.length
      ? resolved.topUpPacks
      : config.topUpPacks.map((p) => ({ id: p.id, units: p.units, price: p.priceUSD ?? 1, currency: "USD" }));
    if (!list.length) return null;
    const sorted = [...list].sort((a, b) => a.units - b.units);
    return sorted.find((p) => p.units >= breakdown.total) ?? sorted[sorted.length - 1];
  }, [config.topUpPacks, resolved?.topUpPacks, breakdown.total]);

  const rows = [
    { label: "AI Call minutes", value: callMins, set: setCallMins, max: 1000, rate: r.callMinute, unit: "min", credits: breakdown.callsCr, color: SERVICE_COLORS.calls, Icon: IconPhone },
    { label: "WhatsApp messages", value: waMsgs, set: setWaMsgs, max: 5000, rate: r.whatsappMessage, unit: "msg", credits: breakdown.waCr, color: SERVICE_COLORS.whatsapp, Icon: IconBrandWhatsapp },
    { label: "Leads to fetch", value: leads, set: setLeads, max: 5000, rate: r.lead, unit: "lead", credits: breakdown.leadsCr, color: SERVICE_COLORS.leads, Icon: IconUsers },
    { label: "Emails", value: emails, set: setEmails, max: 5000, rate: r.email, unit: "email", credits: breakdown.emailCr, color: SERVICE_COLORS.email, Icon: IconMail },
    { label: "AI Assistant (k tokens)", value: assistant1k, set: setAssistant1k, max: 500, rate: r.assistant1k, unit: "1k", credits: breakdown.assistantCr, color: SERVICE_COLORS.assistant, Icon: IconSparkles },
  ];

  return (
    <div
      data-rubber-skip="true"
      style={{
        background: "var(--color-bg2)",
        border: "1px solid var(--color-bg4)",
        borderRadius: 16,
        padding: compact ? "18px 20px" : "24px 26px",
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5">
          <span
            style={{
              width: 32,
              height: 32,
              borderRadius: 9,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "rgba(31,122,58,0.14)",
              color: "var(--color-primary)",
            }}
          >
            <IconCalculator size={16} />
          </span>
          <div>
            <h3 className="text-[14.5px] font-bold text-text m-0">Credit Calculator</h3>
            <p className="text-[11.5px] text-text3 m-0">
              Adjust sliders or enter exact numbers — credits calculate live.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          {!externalResolved && (
            <select
              aria-label="Currency"
              value={currency ? activeCurrency : "AUTO"}
              onChange={(e) => {
                const val = e.target.value;
                if (val === "AUTO") {
                  setCurrency("");
                  clearPreferredCurrency();
                } else {
                  setCurrency(val);
                  setPreferredCurrency(val);
                }
              }}
              className="rounded-lg border border-bg4 bg-bg3 px-2.5 py-1.5 text-[12px] font-semibold text-text2 outline-none cursor-pointer"
            >
              <option value="AUTO">Auto ({activeCurrency})</option>
              {(resolved?.availableCurrencies ?? ["USD", "INR", "EUR", "GBP"]).map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          )}
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wider text-text3 font-semibold">Total Credits Needed</div>
            <div className="text-[22px] font-extrabold font-mono text-text leading-tight">
              {breakdown.total.toLocaleString("en-IN")} <span className="text-[12px] font-semibold text-text3">credits</span>
            </div>
          </div>
        </div>
      </div>

      {/* Multi-color preview bar */}
      <div className="h-2.5 w-full rounded-full overflow-hidden flex mb-4" style={{ background: "var(--color-bg3)" }}>
        {breakdown.total > 0 && rows.map((row) => {
          const pct = (row.credits / breakdown.total) * 100;
          if (pct <= 0) return null;
          return (
            <div
              key={row.label}
              title={`${row.label}: ${row.credits.toLocaleString("en-IN")} credits`}
              style={{ width: `${pct}%`, background: row.color, transition: "width 0.25s ease" }}
            />
          );
        })}
      </div>

      <div className="grid gap-3 mb-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(165px, 1fr))" }}>
        {rows.map(({ label, value, set, max, rate, unit, credits, color, Icon }) => {
          const sliderVal = Math.min(max, value);
          const pct = Math.min(100, Math.round((value / max) * 100));
          const aboveSlider = value > max;
          return (
            <div
              key={label}
              className="rounded-xl border border-bg4 bg-bg3 p-3 flex flex-col gap-2 min-w-0 overflow-hidden"
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-text2 min-w-0">
                  <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: color }} />
                  <Icon size={13} style={{ color, flexShrink: 0 }} />
                  <span className="truncate">{label}</span>
                </span>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => set(Math.max(0, value - 1))}
                  disabled={value <= 0}
                  aria-label={`Decrease ${label}`}
                  className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md border border-bg4 bg-bg2 text-[13px] font-bold text-text2 disabled:opacity-40 cursor-pointer"
                >
                  −
                </button>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  placeholder="0"
                  value={value === 0 ? "" : String(value)}
                  onChange={(e) => set(nonNegInt(e.target.value.replace(/\D/g, "")))}
                  className="min-w-0 flex-1 rounded-md border border-bg4 bg-bg2 py-1 px-1.5 text-center text-[13.5px] font-mono font-bold text-text outline-none placeholder:text-text3"
                />
                <button
                  type="button"
                  onClick={() => set(value + 1)}
                  aria-label={`Increase ${label}`}
                  className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md border border-bg4 bg-bg2 text-[13px] font-bold text-text2 cursor-pointer"
                >
                  +
                </button>
              </div>

              <div className="flex flex-col gap-1">
                <input
                  type="range"
                  min={0}
                  max={max}
                  step={1}
                  value={sliderVal}
                  onChange={(e) => set(nonNegInt(e.target.value))}
                  className="w-full cursor-pointer"
                  style={{ accentColor: color }}
                />
                <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-text3 min-w-0">
                  <span className="flex-shrink-0">0</span>
                  <span className="truncate">{aboveSlider ? "Custom" : `Max ${max.toLocaleString("en-IN")}`}</span>
                </div>
                <div className="h-1.5 w-full rounded-full overflow-hidden" style={{ background: "var(--color-bg4)" }}>
                  <div
                    style={{
                      width: `${pct}%`,
                      height: "100%",
                      background: color,
                      transition: "width 0.15s ease",
                    }}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px] text-text3 min-w-0">
                <span className="whitespace-nowrap flex-shrink-0">{rate} CRD / {unit}</span>
                <strong className="font-mono text-text2 truncate">{credits.toLocaleString("en-IN")} CRD</strong>
              </div>
            </div>
          );
        })}
      </div>

      <div
        className="rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3"
        style={{ background: "var(--color-bg3)", border: "1px solid var(--color-bg4)" }}
      >
        <div className="text-[12.5px] text-text2">
          Recommended monthly plan:{" "}
          <strong className="text-text">{recommendedPlan.name}</strong>{" "}
          <span className="text-text3">
            ({recommendedPlan.creditsPerMonth.toLocaleString("en-IN")} credits/mo
            {recommendedPlan.price > 0 ? ` · ${formatMoney(recommendedPlan.price, recommendedPlan.currency)}/mo` : " · Free"})
          </span>
        </div>
        {recommendedPack && (
          <div className="text-[12px] text-text3">
            Or top-up pack:{" "}
            <strong className="text-text2">
              {recommendedPack.units.toLocaleString("en-IN")} credits for {formatMoney(recommendedPack.price, recommendedPack.currency)}
            </strong>
          </div>
        )}
      </div>
    </div>
  );
}
