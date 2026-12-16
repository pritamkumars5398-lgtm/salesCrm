"use client";
import { crmFetch } from "@/lib/api/client";
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { IconAlertTriangle, IconX, IconCrown, IconCoins } from "@tabler/icons-react";
import { useAppStore } from "@/store/useAppStore";
import type { TopUpCredits } from "@/lib/topups";
import { USAGE_CHANGED_EVENT } from "@/lib/topup-checkout";
import TopUpPacks from "@/components/billing/TopUpPacks";

interface UsageData {
  month: string;
  plan: { name: string; limits: Record<string, number>; creditsPerMonth?: number };
  credits?: TopUpCredits;
  canBuy?: boolean;
  wallet?: {
    monthlyGrant: number;
    monthlyUsed: number;
    monthlyLeft: number;
    purchasedCredits: number;
    available: number;
  };
}

type Alert = { level: "near" | "out"; available: number; grant: number };

const REFRESH_MS = 5 * 60_000;

function sessionGet(key: string) {
  try { return sessionStorage.getItem(key); } catch { return null; }
}
function sessionSet(key: string) {
  try { sessionStorage.setItem(key, "1"); } catch { /* private mode */ }
}

function resetDay(month: string) {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m, 1).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

/**
 * App-wide credit warnings: banner when the shared wallet is low / empty,
 * with credit packs and an upgrade link.
 */
export default function UsageAlerts() {
  const { activeAgent, currentPage } = useAppStore();
  const router = useRouter();
  const [data, setData] = useState<UsageData | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [popup, setPopup] = useState<Alert | null>(null);

  const load = useCallback(() => {
    if (!activeAgent) return;
    crmFetch(`/api/usage?agentId=${activeAgent._id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setData(d))
      .catch(() => {});
  }, [activeAgent?._id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    load();
    const t = setInterval(load, REFRESH_MS);
    window.addEventListener(USAGE_CHANGED_EVENT, load);
    window.addEventListener("crm:data-changed", load);
    return () => {
      clearInterval(t);
      window.removeEventListener(USAGE_CHANGED_EVENT, load);
      window.removeEventListener("crm:data-changed", load);
    };
  }, [load]);

  let alert: Alert | null = null;
  if (data?.wallet) {
    const { available, monthlyGrant } = data.wallet;
    if (available <= 0) alert = { level: "out", available, grant: monthlyGrant };
    else if (monthlyGrant > 0 && available <= monthlyGrant * 0.2) {
      alert = { level: "near", available, grant: monthlyGrant };
    }
  }
  const signature = data && alert ? `${data.month}:${alert.level}:${alert.available}` : "";

  useEffect(() => {
    setDismissed(!!signature && sessionGet(`usageBanner:${signature}`) === "1");
  }, [signature]);

  useEffect(() => {
    if (!data || !alert || popup || currentPage === "plans") return;
    if (alert.level !== "out") return;
    if (sessionGet(`limitPopup:${data.month}:credits`) === "1") return;
    sessionSet(`limitPopup:${data.month}:credits`);
    setPopup(alert);
  }, [signature]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data || !activeAgent || !alert) return null;
  const goPlans = () => router.push(`/plans/${activeAgent._id}`);

  const banner = !dismissed && currentPage !== "plans" && (
    <div
      className="flex items-center gap-3 px-4 py-2 text-[12.5px] border-b"
      style={{
        background: alert.level === "out" ? "rgba(239,68,68,0.1)" : "rgba(245,158,11,0.1)",
        borderColor: alert.level === "out" ? "rgba(239,68,68,0.3)" : "rgba(245,158,11,0.3)",
        color: "var(--color-text)",
      }}
    >
      <IconAlertTriangle size={15} style={{ color: alert.level === "out" ? "#ef4444" : "#f59e0b", flexShrink: 0 }} />
      <span className="flex-1 min-w-0">
        {alert.level === "out" ? (
          <><strong>Credits used up</strong> — calls, WhatsApp and email pause until you buy more or {resetDay(data.month)}</>
        ) : (
          <><strong>Credits low</strong>: {alert.available.toLocaleString("en-IN")} left of {alert.grant.toLocaleString("en-IN")} this month</>
        )}
      </span>
      <button type="button" onClick={() => setPopup(alert)} className="shrink-0 px-2.5 py-1 rounded-md text-[12px] font-bold text-white border-none cursor-pointer" style={{ background: "var(--color-primary)" }}>
        Buy credits
      </button>
      <button type="button" onClick={goPlans} className="shrink-0 px-2.5 py-1 rounded-md text-[12px] font-semibold bg-bg2 border border-bg4 text-text cursor-pointer">
        Upgrade
      </button>
      <button type="button" aria-label="Hide" onClick={() => { sessionSet(`usageBanner:${signature}`); setDismissed(true); }} className="shrink-0 p-1 bg-transparent border-none cursor-pointer text-text3">
        <IconX size={14} />
      </button>
    </div>
  );

  const modal = popup && createPortal(
    <div data-open="overlay" onClick={() => setPopup(null)} style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(15,23,42,0.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div data-open="panel" onClick={(e) => e.stopPropagation()} className="w-full max-w-[440px] rounded-2xl border border-bg4 bg-bg2 p-5 flex flex-col gap-4 shadow-2xl">
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ background: "rgba(245,158,11,0.15)", color: "#f59e0b" }}>
            <IconCoins size={20} />
          </span>
          <div className="flex-1 min-w-0">
            <h3 className="text-[16px] font-bold text-text m-0">
              {popup.level === "out" ? "You've used all your credits" : "Credits almost used up"}
            </h3>
            <p className="text-[12.5px] text-text3 m-0 mt-1">
              {popup.available.toLocaleString("en-IN")} left on the {data.plan.name} plan this month.
              {" "}AI calls are 20 credits/min; WhatsApp and email are 1 each. Buy a pack to keep going, or upgrade.
            </p>
          </div>
          <button type="button" aria-label="Close" onClick={() => setPopup(null)} className="p-1 bg-transparent border-none cursor-pointer text-text3"><IconX size={16} /></button>
        </div>
        <TopUpPacks credits={data.credits} canBuy={!!data.canBuy} onBought={() => setPopup(null)} />
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => { setPopup(null); goPlans(); }} className="flex-1 flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-[13px] font-bold text-white border-none cursor-pointer" style={{ background: "linear-gradient(135deg,#1f7a3a,#2f9b4a)" }}>
            <IconCrown size={15} /> See bigger plans
          </button>
          <button type="button" onClick={() => setPopup(null)} className="px-4 py-2 rounded-lg text-[13px] font-semibold bg-bg3 border border-bg4 text-text2 cursor-pointer">Not now</button>
        </div>
      </div>
    </div>,
    document.body,
  );

  return <>{banner}{modal}</>;
}
