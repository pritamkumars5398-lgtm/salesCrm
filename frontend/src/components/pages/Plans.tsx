"use client";
import { useCallback, useEffect, useState } from "react";
import { IconCheck, IconBolt, IconTrendingUp, IconCrown, IconRocket } from "@tabler/icons-react";
import { useAppStore } from "@/store/useAppStore";
import { PLANS, type PlanId, type Plan, type PlanLimits } from "@/lib/plans";
import { apiFetch, apiGet, apiPost } from "@/lib/api/client";
import { openRazorpayCheckout, type CheckoutOrder } from "@/lib/razorpay-checkout";
import TopUpPacks from "@/components/billing/TopUpPacks";
import CreditCalculator, { SERVICE_COLORS, type PricingConfigPayload, type ResolvedPricingPayload } from "@/components/billing/CreditCalculator";
import {
  clearPreferredCurrency,
  CURRENCY_CHANGED_EVENT,
  detectDefaultCurrency,
  formatMoney,
  getSavedCurrency,
  setPreferredCurrency,
} from "@/lib/i18n/currency";
import { USAGE_CHANGED_EVENT } from "@/lib/topup-checkout";
import type { TopUpCredits } from "@/lib/topups";
import PlanStatusBanner, { type BillingPlan } from "@/components/billing/PlanStatusBanner";
import PaymentHistory, { type PaymentRow } from "@/components/billing/PaymentHistory";
import SoonBadge from "@/components/ui/SoonBadge";
import { SMS_COMING_SOON } from "@/lib/constants/coming-soon";

interface BillingData {
  enabled: boolean;
  mode?: "real" | "fake";
  canPay: boolean;
  plan: BillingPlan | null;
  payments: PaymentRow[];
}

interface UsageData {
  planId: PlanId;
  plan: Plan & { limits: PlanLimits; creditsPerMonth?: number };
  usage: {
    leadsScraped: number;
    messagesSent: number;
    callsMade: number;
    callMinutes?: number;
    emailsSent: number;
    smsSent: number;
    assistantTokens?: number;
    creditsUsed?: number;
  };
  month: string;
  /** bought top-up units still left (organization workspaces only) */
  credits?: TopUpCredits;
  wallet?: {
    monthlyGrant: number;
    monthlyUsed: number;
    monthlyLeft: number;
    purchasedCredits: number;
    available: number;
    rates?: Record<string, number>;
    breakdown?: {
      calls: number;
      whatsapp: number;
      leads: number;
      email: number;
      sms: number;
      assistant: number;
    };
  };
  pricing?: PricingConfigPayload;
  resolvedPricing?: ResolvedPricingPayload;
  geo?: { currency: string; country: string | null; detectedBy: "explicit" | "geoip" | "default" };
  canBuy?: boolean;
}

const PLAN_ICONS: Record<PlanId, React.ElementType> = {
  free: IconBolt,
  starter: IconTrendingUp,
  growth: IconRocket,
  pro: IconCrown,
};

function UsageMeter({ label, used, limit, color, extra = 0 }: { label: string; used: number; limit: number; color: string; extra?: number }) {
  const pct = limit === -1 ? 0 : Math.min(100, Math.round((used / limit) * 100));
  const isNear = pct >= 80 && extra <= 0;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: 12, color: "var(--color-text2)", fontWeight: 600 }}>{label}</span>
        <span style={{ fontSize: 11, color: isNear ? "#ef4444" : "var(--color-text3)", fontWeight: 600 }}>
          {limit === -1 ? `${used.toLocaleString()} used · Unlimited` : `${used.toLocaleString()} / ${limit.toLocaleString()}`}
          {extra > 0 && limit !== -1 && <span style={{ color: "#10b981" }}> · +{extra.toLocaleString()} extra</span>}
        </span>
      </div>
      <div style={{ height: 6, borderRadius: 99, background: "var(--color-bg4)", overflow: "hidden" }}>
        {/* Unlimited: nothing to fill up, so no bar */}
        <div style={{
          height: "100%",
          width: limit === -1 ? "0%" : `${pct}%`,
          borderRadius: 99,
          background: isNear ? "#ef4444" : color,
          transition: "width 0.5s ease",
        }} />
      </div>
    </div>
  );
}

function PlanCard({
  planId, currentPlanId, onSelect, busy, canPay, paymentsEnabled, isFake, dynPlan, currency = "USD",
}: {
  planId: PlanId;
  currentPlanId: PlanId;
  onSelect: (id: PlanId) => void;
  busy: boolean;
  canPay: boolean;
  paymentsEnabled: boolean;
  isFake?: boolean;
  dynPlan?: { name: string; price?: number; priceINR?: number; currency?: string; creditsPerMonth: number };
  currency?: string;
}) {
  const basePlan = PLANS[planId];
  const displayPrice = dynPlan?.price ?? dynPlan?.priceINR ?? basePlan.priceINR;
  const displayCurrency = dynPlan?.currency || currency;
  const plan = dynPlan ? { ...basePlan, name: dynPlan.name, priceINR: displayPrice, creditsPerMonth: dynPlan.creditsPerMonth } : basePlan;
  const Icon = PLAN_ICONS[planId];
  const isCurrent = planId === currentPlanId;
  const isDowngrade = Object.keys(PLANS).indexOf(planId) < Object.keys(PLANS).indexOf(currentPlanId);
  const blocked = !canPay || (planId !== "free" && !paymentsEnabled);
  const formattedPrice = formatMoney(displayPrice, displayCurrency);
  const label = busy ? (isFake ? "Activating…" : "Opening…")
    : planId === "free" ? "Switch to Free"
      : isFake
        ? (isCurrent ? "Extend 30 days (Direct)" : `${isDowngrade ? "Switch" : "Upgrade"} (Direct / Fake)`)
        : isCurrent ? `Extend 30 days · ${formattedPrice}`
          : `${isDowngrade ? "Switch" : "Upgrade"} · Pay ${formattedPrice}`;

  return (
    <div style={{
      border: `1.5px solid ${isCurrent ? plan.color : "var(--color-bg4)"}`,
      borderRadius: 16,
      padding: "24px 20px",
      background: isCurrent ? `${plan.color}0d` : "var(--color-bg2)",
      position: "relative",
      display: "flex",
      flexDirection: "column",
      gap: 16,
      boxShadow: isCurrent ? `0 0 0 3px ${plan.color}22` : "none",
      transition: "box-shadow 0.2s",
    }}>
      {plan.badge && (
        <div style={{
          position: "absolute", top: -11, left: "50%", transform: "translateX(-50%)",
          padding: "2px 12px", borderRadius: 99, fontSize: 10.5, fontWeight: 800,
          background: plan.color, color: "#fff", letterSpacing: "0.05em", whiteSpace: "nowrap",
        }}>
          {plan.badge}
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span style={{
          width: 36, height: 36, borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center",
          background: `${plan.color}18`,
        }}>
          <Icon size={18} style={{ color: plan.color }} />
        </span>
        <div>
          <p style={{ fontSize: 15, fontWeight: 800, color: "var(--color-text)", margin: 0 }}>{plan.name}</p>
          <p style={{ fontSize: 11, color: "var(--color-text3)", margin: 0 }}>
            {displayPrice === 0 ? "Free forever" : `${formattedPrice}/month`}
          </p>
        </div>
        {isCurrent && (
          <span style={{
            marginLeft: "auto", padding: "2px 10px", borderRadius: 99,
            background: `${plan.color}18`, color: plan.color,
            fontSize: 10.5, fontWeight: 700,
          }}>
            Current
          </span>
        )}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {plan.features.map((f) => (
          <div key={f} style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
            <IconCheck size={13} style={{ color: plan.color, marginTop: 1, flexShrink: 0 }} />
            <span style={{ fontSize: 12.5, color: "var(--color-text2)", lineHeight: 1.4 }}>{f}</span>
          </div>
        ))}
      </div>

      {!(isCurrent && planId === "free") && (
        <button
          disabled={busy || blocked}
          title={!canPay ? "Only the organization owner can change the plan" : blocked ? "Online payments aren't set up yet" : undefined}
          onClick={() => onSelect(planId)}
          style={{
            marginTop: "auto",
            padding: "9px 0",
            borderRadius: 10,
            background: isDowngrade ? "var(--color-bg3)" : `linear-gradient(135deg, ${plan.color}, ${plan.color}cc)`,
            color: isDowngrade ? "var(--color-text2)" : "#fff",
            fontSize: 13, fontWeight: 700,
            border: "none", cursor: busy ? "wait" : blocked ? "not-allowed" : "pointer",
            opacity: busy || blocked ? 0.6 : 1,
          }}
        >
          {label}
        </button>
      )}
    </div>
  );
}

export default function Plans() {
  const { activeAgent, agents, showToast, isSuperadmin, askConfirm } = useAppStore();
  const [data, setData] = useState<UsageData | null>(null);
  const [billing, setBilling] = useState<BillingData | null>(null);
  const [busy, setBusy] = useState(false);
  const [currency, setCurrency] = useState<string>(() => getSavedCurrency() || "");

  useEffect(() => {
    const onChange = (e: Event) => {
      const next = (e as CustomEvent<string>).detail;
      setCurrency(typeof next === "string" ? next : "");
    };
    window.addEventListener(CURRENCY_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(CURRENCY_CHANGED_EVENT, onChange);
  }, []);

  const load = useCallback(() => {
    if (!activeAgent) return;
    const qs = currency ? `&currency=${encodeURIComponent(currency)}` : "";
    apiGet<UsageData>(`/api/usage?agentId=${activeAgent._id}${qs}`)
      .then((res) => {
        // Only fall back to OS timezone when GeoIP saw no public IP (e.g. localhost).
        // Do NOT override a real GeoIP resolution (e.g. US -> USD, or a region where admin disabled local currency -> USD).
        if (!currency && res?.geo?.detectedBy === "default") {
          const tzCurrency = detectDefaultCurrency();
          if (tzCurrency !== "USD") {
            return apiGet<UsageData>(`/api/usage?agentId=${activeAgent._id}&currency=${encodeURIComponent(tzCurrency)}`)
              .then(setData)
              .catch(() => setData(res));
          }
        }
        setData(res);
      })
      .catch(() => {});
    apiGet<BillingData>(`/api/billing?agentId=${activeAgent._id}`).then(setBilling).catch(() => {});
  }, [activeAgent?._id, currency]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    window.addEventListener(USAGE_CHANGED_EVENT, load);
    return () => window.removeEventListener(USAGE_CHANGED_EVENT, load);
  }, [load]);

  /** What the new plan's workspace limit means. */
  function limitWarnings(planId: PlanId): string {
    if (!data || !activeAgent) return "";
    const next = PLANS[planId].limits;
    const orgWorkspaces = agents.filter((a) => a.organizationId === activeAgent.organizationId).length;
    return next.workspaces !== -1 && orgWorkspaces > next.workspaces
      ? `\n\nYou have ${orgWorkspaces} workspaces; ${PLANS[planId].name} allows ${next.workspaces}. None are deleted, but you can't add new ones.`
      : "";
  }

  async function switchToFree() {
    if (!activeAgent) return;
    const days = billing?.plan && !billing.plan.expired ? billing.plan.daysLeft : null;
    const lose = days && billing?.plan?.purchased !== "free"
      ? `\n\nYou still have ${days} paid day${days === 1 ? "" : "s"} of ${PLANS[billing!.plan!.purchased].name} - they're lost (no refund).`
      : "";
    if (!(await askConfirm({
      title: "Switch to Free now?",
      message: `${lose}${limitWarnings("free")}`.trim() || undefined,
      confirmLabel: "Switch to Free",
      danger: true,
    }))) return;
    setBusy(true);
    try {
      await apiFetch("/api/usage", { method: "PATCH", body: JSON.stringify({ agentId: activeAgent._id, planId: "free" }) });
      showToast("You're on the Free plan now.", "success");
      load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not change the plan.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function pay(planId: PlanId) {
    if (!activeAgent || !billing) return;
    const current = billing.plan;
    const order = Object.keys(PLANS) as PlanId[];
    if (current && !current.expired && current.purchased !== "free" && current.purchased !== planId && current.daysLeft) {
      const credit = Math.floor(current.daysLeft * PLANS[current.purchased].priceINR / PLANS[planId].priceINR);
      const downgrade = order.indexOf(planId) < order.indexOf(current.purchased);
      const msg = `${PLANS[planId].name} starts as soon as you pay, for 30 days`
        + (credit > 0 ? ` + about ${credit} extra day${credit === 1 ? "" : "s"} from your unused ${PLANS[current.purchased].name} time.` : ".")
        + (downgrade ? limitWarnings(planId) : "");
      if (!(await askConfirm({
        title: `Switch from ${PLANS[current.purchased].name} to ${PLANS[planId].name}?`,
        message: msg,
        confirmLabel: "Switch plan",
      }))) return;
    }
    setBusy(true);
    try {
      const checkout = await apiPost<CheckoutOrder & { fake?: boolean; planId?: PlanId; periodEnd?: string }>("/api/billing/order", {
        agentId: activeAgent._id,
        planId,
        currency: data?.resolvedPricing?.displayCurrency || currency,
      });
      if (checkout.fake) {
        const endFormatted = checkout.periodEnd
          ? new Date(checkout.periodEnd).toLocaleDateString("en-IN", { day: "numeric", month: "short" })
          : "30 days";
        showToast(`Direct subscription activated (Fake Mode) - ${PLANS[checkout.planId || planId].name} is active until ${endFormatted}.`, "success");
        load();
        return;
      }
      const result = await openRazorpayCheckout(checkout, (reason) => showToast(`Payment failed: ${reason} - you can try again in the same window.`, "error"));
      if (!result) {
        showToast("Payment window closed - nothing was charged.");
        return;
      }
      const done = await apiPost<{ planId: PlanId; periodEnd: string }>("/api/billing/verify", { agentId: activeAgent._id, ...result });
      showToast(`Payment received - ${PLANS[done.planId].name} is active until ${new Date(done.periodEnd).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}.`, "success");
      load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Payment couldn't be completed.", "error");
      // If money was taken but confirmation failed here, Razorpay's webhook still applies it.
      load();
    } finally {
      setBusy(false);
    }
  }

  function handleSelect(planId: PlanId) {
    if (busy) return;
    if (planId === "free") switchToFree();
    else pay(planId);
  }

  if (!data) {
    return <div style={{ padding: 40, color: "var(--color-text3)", fontSize: 13 }}>Loading…</div>;
  }

  const { planId, usage } = data;
  const plan = PLANS[planId];
  const limits = data.plan.limits;

  return (
    <div style={{ width: "100%", maxWidth: 1120, margin: "0 auto", padding: "24px 24px 60px", boxSizing: "border-box" }}>
      <div style={{ marginBottom: 28, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <p style={{ fontSize: 13, color: "var(--color-text3)", margin: 0 }}>
          {billing?.plan && !billing.plan.expired && billing.plan.expiresAt
            ? `Active billing cycle · ends ${new Date(billing.plan.expiresAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}`
            : "Current billing cycle usage"}
        </p>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 11.5, color: "var(--color-text3)" }}>Currency</span>
          <select
            aria-label="Display currency"
            value={currency ? (data.resolvedPricing?.displayCurrency || currency) : "AUTO"}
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
            className="rounded-lg border border-bg4 bg-bg2 px-2.5 py-1 text-[12px] font-semibold text-text outline-none cursor-pointer"
          >
            <option value="AUTO">
              Auto ({data.resolvedPricing?.displayCurrency || "USD"})
            </option>
            {(data.resolvedPricing?.availableCurrencies ?? ["USD", "INR", "EUR", "GBP"]).map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
      </div>

      {billing?.plan && (
        <PlanStatusBanner
          plan={billing.plan}
          canPay={billing.canPay}
          paymentsEnabled={billing.enabled}
          busy={busy}
          onRenew={(id) => pay(id)}
        />
      )}
      {billing && !billing.enabled && (
        <p className="mb-4 text-[12px] text-text3">Online payments aren&apos;t set up yet — ask your admin to enable Razorpay under Admin → Payments.</p>
      )}
      {billing?.mode === "fake" && (
        <div style={{
          marginBottom: 20,
          padding: "10px 16px",
          borderRadius: 10,
          background: "rgba(16, 185, 129, 0.1)",
          border: "1px solid rgba(16, 185, 129, 0.3)",
          color: "#10b981",
          fontSize: 13,
          display: "flex",
          alignItems: "center",
          gap: 8,
        }}>
          <span>⚡</span>
          <span><strong>Fake payment mode:</strong> Choosing a plan activates 30 days instantly (no Razorpay). Switch to Real under Admin → Payments when you&apos;re ready.</span>
        </div>
      )}

      {/* Usage meters */}
      <div style={{
        background: "var(--color-bg2)",
        border: "1px solid var(--color-bg4)",
        borderRadius: 16, padding: "20px 22px", marginBottom: 28,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 18 }}>
          <span style={{
            width: 30, height: 30, borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center",
            background: `${plan.color}18`,
          }}>
            {(() => { const Icon = PLAN_ICONS[planId]; return <Icon size={15} style={{ color: plan.color }} />; })()}
          </span>
          <div>
            <p style={{ fontSize: 13, fontWeight: 700, color: "var(--color-text)", margin: 0 }}>
              {plan.name} Plan
              {(data.resolvedPricing?.plans?.[planId]?.price ?? plan.priceINR) > 0 && (
                <span style={{ fontSize: 11, color: "var(--color-text3)", fontWeight: 400, marginLeft: 6 }}>
                  {formatMoney(data.resolvedPricing?.plans?.[planId]?.price ?? plan.priceINR, data.resolvedPricing?.displayCurrency || "USD")}/mo
                </span>
              )}
            </p>
            <p style={{ fontSize: 11, color: "var(--color-text3)", margin: 0 }}>
              {(data.plan as { creditsPerMonth?: number }).creditsPerMonth?.toLocaleString("en-IN")
                ?? plan.creditsPerMonth.toLocaleString("en-IN")}{" "}
              credits / month · AI call {data.wallet?.rates?.callMinute ?? 20}/min · WhatsApp {data.wallet?.rates?.whatsappMessage ?? 1}/msg · Email {data.wallet?.rates?.email ?? 1}/msg
            </p>
          </div>
        </div>
        {data.wallet && (() => {
          const w = data.wallet;
          const totalPool = Math.max(1, w.monthlyGrant + w.purchasedCredits);
          const bd = w.breakdown ?? { calls: 0, whatsapp: 0, leads: 0, email: 0, sms: 0, assistant: 0 };
          const segments = [
            { key: "calls", label: "AI Calls", credits: bd.calls, detail: `${usage.callMinutes ?? 0} min`, color: SERVICE_COLORS.calls },
            { key: "whatsapp", label: "WhatsApp", credits: bd.whatsapp, detail: `${usage.messagesSent} msgs`, color: SERVICE_COLORS.whatsapp },
            { key: "leads", label: "Leads", credits: bd.leads, detail: `${usage.leadsScraped} leads`, color: SERVICE_COLORS.leads },
            { key: "email", label: "Email", credits: bd.email, detail: `${usage.emailsSent} emails`, color: SERVICE_COLORS.email },
            { key: "assistant", label: "AI Assistant", credits: bd.assistant, detail: `${Math.ceil((usage.assistantTokens ?? 0) / 1000)}k tokens`, color: SERVICE_COLORS.assistant },
          ];
          const sumBreakdown = segments.reduce((a, s) => a + s.credits, 0);
          return (
            <div style={{ marginBottom: 18 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6 }}>
                <span style={{ fontSize: 12.5, color: "var(--color-text2)", fontWeight: 700 }}>
                  Total Credits (Shared Pool)
                </span>
                <span style={{ fontSize: 12, fontFamily: "var(--font-mono)", color: "var(--color-text2)" }}>
                  <strong style={{ color: "var(--color-text)" }}>{w.available.toLocaleString("en-IN")}</strong> remaining / {totalPool.toLocaleString("en-IN")} total
                  {w.purchasedCredits > 0 && (
                    <span style={{ marginLeft: 6, fontSize: 11, color: "var(--color-primary)" }}>
                      ({w.monthlyLeft.toLocaleString("en-IN")} base + {w.purchasedCredits.toLocaleString("en-IN")} top-up)
                    </span>
                  )}
                </span>
              </div>
              <div style={{ height: 10, borderRadius: 999, background: "var(--color-bg3)", overflow: "hidden", display: "flex" }}>
                {segments.map((s) => {
                  const pct = (s.credits / totalPool) * 100;
                  if (pct <= 0) return null;
                  return (
                    <div
                      key={s.key}
                      title={`${s.label}: ${s.credits.toLocaleString("en-IN")} credits (${s.detail})`}
                      style={{ width: `${Math.min(100, pct)}%`, background: s.color, height: "100%", transition: "width 0.4s ease" }}
                    />
                  );
                })}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 16px", marginTop: 10 }}>
                {segments.map((s) => (
                  <span key={s.key} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--color-text2)" }}>
                    <span style={{ width: 8, height: 8, borderRadius: "50%", background: s.color, display: "inline-block" }} />
                    <span>{s.label}:</span>
                    <strong style={{ fontFamily: "var(--font-mono)", color: "var(--color-text)" }}>{s.credits.toLocaleString("en-IN")} CRD</strong>
                    <span style={{ color: "var(--color-text3)" }}>({s.detail})</span>
                  </span>
                ))}
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--color-text2)", marginLeft: "auto" }}>
                  <span style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--color-bg4)", display: "inline-block" }} />
                  <span>Remaining:</span>
                  <strong style={{ fontFamily: "var(--font-mono)", color: "var(--color-primary)" }}>{w.available.toLocaleString("en-IN")} credits</strong>
                </span>
              </div>
              {sumBreakdown === 0 && w.monthlyUsed > 0 && (
                <p style={{ fontSize: 11, color: "var(--color-text3)", margin: "6px 0 0" }}>
                  {w.monthlyUsed.toLocaleString("en-IN")} credits used this month.
                </p>
              )}
            </div>
          );
        })()}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
          {[
            {
              label: "Leads fetched",
              used: usage.leadsScraped.toLocaleString("en-IN"),
              credits: data.wallet?.breakdown?.leads ?? 0,
              rate: `${data.wallet?.rates?.lead ?? 2} CRD / lead`,
              disabled: false,
            },
            {
              label: "WhatsApp messages",
              used: usage.messagesSent.toLocaleString("en-IN"),
              credits: data.wallet?.breakdown?.whatsapp ?? 0,
              rate: `${data.wallet?.rates?.whatsappMessage ?? 1} CRD / msg`,
              disabled: false,
            },
            {
              label: "AI calls",
              used: `${usage.callsMade.toLocaleString("en-IN")} calls · ${usage.callMinutes ?? 0} min`,
              credits: data.wallet?.breakdown?.calls ?? 0,
              rate: `${data.wallet?.rates?.callMinute ?? 20} CRD / min`,
              disabled: false,
            },
            {
              label: "Emails",
              used: usage.emailsSent.toLocaleString("en-IN"),
              credits: data.wallet?.breakdown?.email ?? 0,
              rate: `${data.wallet?.rates?.email ?? 1} CRD / email`,
              disabled: false,
            },
            {
              label: "AI assistant (LLM)",
              used: `${(usage.assistantTokens ?? 0).toLocaleString("en-IN")} tokens`,
              credits: data.wallet?.breakdown?.assistant ?? 0,
              rate: `${data.wallet?.rates?.assistant1k ?? 1} CRD / 1k tokens`,
              disabled: false,
            },
          ].map((item) => (
            <div
              key={item.label}
              style={{
                padding: "10px 12px",
                borderRadius: 10,
                background: "var(--color-bg3)",
                border: "1px solid var(--color-bg4)",
                display: "flex",
                flexDirection: "column",
                gap: 4,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: "var(--color-text2)" }}>{item.label}</span>
                <span style={{ fontSize: 11, fontFamily: "var(--font-mono)", color: item.disabled ? "var(--color-red)" : "var(--color-text3)" }}>
                  {item.disabled ? "Disabled" : item.rate}
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
                <span style={{ fontSize: 13, fontWeight: 700, fontFamily: "var(--font-mono)", color: "var(--color-text)" }}>
                  {item.used}
                </span>
                <span style={{ fontSize: 11.5, fontFamily: "var(--font-mono)", color: "var(--color-text3)" }}>
                  {item.credits.toLocaleString("en-IN")} CRD
                </span>
              </div>
            </div>
          ))}
          {SMS_COMING_SOON ? (
            <div
              style={{
                padding: "10px 12px",
                borderRadius: 10,
                background: "var(--color-bg3)",
                border: "1px solid var(--color-bg4)",
                display: "flex",
                flexDirection: "column",
                gap: 4,
              }}
            >
              <span style={{ fontSize: 12, color: "var(--color-text2)", fontWeight: 600, display: "flex", alignItems: "center", gap: 6 }}>
                SMS <SoonBadge label="Coming soon" />
              </span>
              <span style={{ fontSize: 11, color: "var(--color-text3)" }}>Text messages to leads are on the way.</span>
            </div>
          ) : (
            <div
              style={{
                padding: "10px 12px",
                borderRadius: 10,
                background: "var(--color-bg3)",
                border: "1px solid var(--color-bg4)",
                display: "flex",
                flexDirection: "column",
                gap: 4,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: "var(--color-text2)" }}>SMS</span>
                <span style={{ fontSize: 11, fontFamily: "var(--font-mono)", color: "var(--color-text3)" }}>
                  {data.wallet?.rates?.sms ?? 2} CRD / SMS
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
                <span style={{ fontSize: 13, fontWeight: 700, fontFamily: "var(--font-mono)", color: "var(--color-text)" }}>
                  {usage.smsSent.toLocaleString("en-IN")}
                </span>
                <span style={{ fontSize: 11.5, fontFamily: "var(--font-mono)", color: "var(--color-text3)" }}>
                  {(data.wallet?.breakdown?.sms ?? 0).toLocaleString("en-IN")} CRD
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Credit packs */}
      {data.credits && (
        <div style={{ marginBottom: 32 }}>
          <p style={{ fontSize: 10.5, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--color-text3)", margin: "0 0 4px" }}>
            Buy credits
          </p>
          <p style={{ fontSize: 12.5, color: "var(--color-text3)", margin: "0 0 14px" }}>
            One shared wallet for calls (per minute), WhatsApp, email, leads, and assistant. Purchased credits never expire.
          </p>
          <TopUpPacks
            credits={data.credits}
            canBuy={!!data.canBuy && !!billing?.enabled}
            onBought={load}
            packs={data.resolvedPricing?.topUpPacks}
            rates={data.resolvedPricing?.creditRates ?? data.pricing?.creditRates}
            currency={data.resolvedPricing?.displayCurrency || currency}
          />
        </div>
      )}

      {/* Credit Calculator */}
      <div style={{ marginBottom: 32 }}>
        <CreditCalculator config={data.pricing} resolved={data.resolvedPricing} />
      </div>

      {/* Plan cards */}
      <p style={{ fontSize: 10.5, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--color-text3)", marginBottom: 14 }}>
        Choose a plan
      </p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 12 }}>
        {(Object.keys(PLANS) as PlanId[]).map((id) => (
          <PlanCard
            key={id}
            planId={id}
            currentPlanId={planId}
            onSelect={handleSelect}
            busy={busy}
            canPay={billing?.canPay ?? false}
            paymentsEnabled={billing?.enabled ?? false}
            isFake={billing?.mode === "fake"}
            dynPlan={data.resolvedPricing?.plans?.[id] ?? data.pricing?.plans?.[id]}
            currency={data.resolvedPricing?.displayCurrency || currency}
          />
        ))}
      </div>

      <PaymentHistory payments={billing?.payments ?? []} />

      {/* Revenue context - the platform's own numbers, not for customers */}
      {isSuperadmin && <div style={{
        marginTop: 32, padding: "18px 20px",
        background: "rgba(31,122,58,0.05)",
        border: "1px solid rgba(31,122,58,0.15)",
        borderRadius: 12,
      }}>
        <p style={{ fontSize: 12.5, fontWeight: 700, color: "var(--color-primary)", margin: "0 0 8px" }}>
          SalesAgent Economics (your SaaS math)
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 12 }}>
          {[
            { label: "500 free users → 10% convert", value: "₹1,12,430 MRR" },
            { label: "2,000 free users → 10% convert", value: "₹4,49,720 MRR" },
            { label: "Fixed infra cost", value: "₹7,300/mo" },
          ].map(({ label, value }) => (
            <div key={label} style={{ padding: "10px 14px", background: "var(--color-bg2)", borderRadius: 10 }}>
              <p style={{ fontSize: 18, fontWeight: 800, color: "var(--color-text)", margin: "0 0 3px" }}>{value}</p>
              <p style={{ fontSize: 11, color: "var(--color-text3)", margin: 0 }}>{label}</p>
            </div>
          ))}
        </div>
      </div>}
    </div>
  );
}

