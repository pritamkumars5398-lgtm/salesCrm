"use client";
import { useState } from "react";
import { IconCoins, IconPlus } from "@tabler/icons-react";
import { TOPUP_PACKS, creditPackHint, type TopUpCredits } from "@/lib/topups";
import { CREDIT_RATE_LABELS } from "@/lib/credits";
import { buyTopUp } from "@/lib/topup-checkout";
import { formatMoney } from "@/lib/i18n/currency";
import { useAppStore } from "@/store/useAppStore";

/** Buy unified credit packs for the shared wallet. */
export default function TopUpPacks({
  credits,
  canBuy,
  onBought,
  packs,
  rates,
  currency = "USD",
}: {
  credits?: Partial<TopUpCredits>;
  canBuy: boolean;
  /** @deprecated per-feature filter — ignored; wallet is shared */
  only?: string;
  onBought?: () => void;
  packs?: { id: string; units: number; price: number; currency?: string }[];
  rates?: Record<string, number>;
  currency?: string;
}) {
  const { activeAgent, showToast } = useAppStore();
  const [busy, setBusy] = useState<string | null>(null);
  const left = credits?.credits ?? 0;
  const activePacks = packs?.length
    ? packs
    : TOPUP_PACKS.map((p) => ({ id: p.id, units: p.units, price: p.priceINR, currency: "INR" }));
  const callRate = rates?.callMinute ?? CREDIT_RATE_LABELS.callMinute.credits;
  const waRate = rates?.whatsappMessage ?? CREDIT_RATE_LABELS.whatsappMessage.credits;

  async function buy(packId: string, units: number) {
    if (!activeAgent || busy) return;
    setBusy(packId);
    const ok = await buyTopUp(activeAgent._id, packId, showToast, { currency, units });
    setBusy(null);
    if (ok) onBought?.();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-xl border border-bg4 bg-bg2 p-4 flex items-center gap-3">
        <span
          className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
          style={{ background: "rgba(245,158,11,0.15)", color: "#f59e0b" }}
        >
          <IconCoins size={20} />
        </span>
        <div className="min-w-0">
          <p className="text-[14px] font-bold text-text m-0">Credit wallet</p>
          <p className="text-[12.5px] text-text3 m-0">
            {left > 0
              ? `${left.toLocaleString("en-IN")} purchased credits left (never expire)`
              : "No purchased credits — buy a pack when the monthly grant runs out"}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {activePacks.map((p) => {
          const mins = callRate > 0 ? Math.floor(p.units / callRate) : 0;
          const wa = waRate > 0 ? Math.floor(p.units / waRate) : 0;
          const packCur = p.currency || currency;
          return (
            <button
              key={p.id}
              type="button"
              disabled={!canBuy || !!busy}
              onClick={() => buy(p.id, p.units)}
              className="flex flex-col gap-2 px-4 py-4 rounded-xl border border-bg4 bg-bg2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed text-left hover:border-[var(--color-primary)]"
            >
              <span className="flex items-center gap-1.5 text-[15px] font-bold text-text">
                <IconPlus size={14} /> {p.units.toLocaleString("en-IN")} credits
              </span>
              <span className="text-[12px] text-text3">
                {rates ? `≈ ${mins.toLocaleString("en-IN")} call min or ${wa.toLocaleString("en-IN")} WhatsApp` : creditPackHint(p.units)}
              </span>
              <span className="text-[14px] font-bold mt-1" style={{ color: "var(--color-primary)" }}>
                {busy === p.id ? "…" : formatMoney(p.price, packCur)}
              </span>
            </button>
          );
        })}
      </div>

      <div className="rounded-xl border border-bg4 bg-bg3 p-3">
        <p className="text-[11.5px] font-semibold uppercase tracking-wide text-text3 m-0 mb-2">How credits are spent</p>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {(Object.keys(CREDIT_RATE_LABELS) as (keyof typeof CREDIT_RATE_LABELS)[]).map((k) => {
            const r = CREDIT_RATE_LABELS[k];
            const cr = rates?.[k] ?? r.credits;
            return (
              <p key={k} className="text-[12.5px] text-text2 m-0">
                <strong className="text-text">{cr}</strong> / {r.unit} · {r.label}
              </p>
            );
          })}
        </div>
      </div>

      {!canBuy && (
        <p className="text-[12px] text-text3 m-0">Only the organization owner can buy credit packs.</p>
      )}
    </div>
  );
}
