"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  IconCheck,
  IconPencil,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconTrash,
  IconWorld,
  IconX,
} from "@tabler/icons-react";
import { crmFetch } from "@/lib/api/client";
import { useAppStore } from "@/store/useAppStore";
import { type PlanId } from "@/lib/plans";
import { Card, PageHeader } from "./ui";
import { calcFxDefault, getWorldCurrencies, searchWorldCurrencies, type WorldCurrencyInfo } from "@/lib/i18n/world-currencies";
import { getCurrencySymbol } from "@/lib/i18n/currency";

interface CurrencyOverride {
  currency: string;
  enabled: boolean;
  plans?: Partial<Record<PlanId, number>>;
  topUpPacks?: Record<string, number>;
}

interface PricingState {
  baseCurrency?: "USD";
  creditRates: Record<string, number>;
  plans: Record<PlanId, { name: string; priceUSD: number; priceINR: number; creditsPerMonth: number }>;
  topUpPacks: { id: string; units: number; priceUSD: number; priceINR: number }[];
  currencyOverrides: Record<string, CurrencyOverride>;
  fx?: { rates: Record<string, number>; updatedAt: string; source: string };
}

const PLAN_ORDER: PlanId[] = ["free", "starter", "growth", "pro"];

export default function AdminPlanPricing() {
  const { showToast } = useAppStore();
  const [pricing, setPricing] = useState<PricingState | null>(null);
  const [savedPricing, setSavedPricing] = useState<PricingState | null>(null);
  const [editingBase, setEditingBase] = useState(false);
  const [savingSection, setSavingSection] = useState<"base" | "regional" | null>(null);
  const [refreshingFx, setRefreshingFx] = useState(false);

  // Searchable world currency dropdown state
  const worldCurrencies = useMemo(() => getWorldCurrencies(), []);
  const [selectedCurrency, setSelectedCurrency] = useState<string>("INR");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [configuredFilter, setConfiguredFilter] = useState("");
  const searchContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape") setDropdownOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, []);

  useEffect(() => {
    crmFetch("/api/admin/pricing")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.plans) {
          setPricing(d);
          setSavedPricing(d);
        }
      })
      .catch(() => {});
  }, []);

  const filteredCurrencies = useMemo(() => {
    const nonUsd = worldCurrencies.filter((c) => c.code !== "USD");
    return searchWorldCurrencies(nonUsd, searchQuery);
  }, [worldCurrencies, searchQuery]);

  const metaByCode = useMemo(() => {
    const map = new Map<string, WorldCurrencyInfo>();
    for (const c of worldCurrencies) map.set(c.code, c);
    return map;
  }, [worldCurrencies]);

  const selectedMeta = useMemo(
    () => metaByCode.get(selectedCurrency) ?? { code: selectedCurrency, symbol: getCurrencySymbol(selectedCurrency), name: selectedCurrency, countries: [] },
    [metaByCode, selectedCurrency],
  );

  const isBaseDirty = useMemo(() => {
    if (!pricing || !savedPricing) return false;
    return (
      JSON.stringify(pricing.plans) !== JSON.stringify(savedPricing.plans)
      || JSON.stringify(pricing.topUpPacks) !== JSON.stringify(savedPricing.topUpPacks)
    );
  }, [pricing, savedPricing]);

  const isRegionalDirty = useMemo(() => {
    if (!pricing || !savedPricing) return false;
    return JSON.stringify(pricing.currencyOverrides ?? {}) !== JSON.stringify(savedPricing.currencyOverrides ?? {});
  }, [pricing, savedPricing]);

  async function saveSection(section: "base" | "regional") {
    if (!pricing || !savedPricing) return;
    setSavingSection(section);
    try {
      const payload =
        section === "base"
          ? {
              creditRates: savedPricing.creditRates,
              plans: pricing.plans,
              topUpPacks: pricing.topUpPacks,
              currencyOverrides: savedPricing.currencyOverrides,
            }
          : {
              creditRates: savedPricing.creditRates,
              plans: savedPricing.plans,
              topUpPacks: savedPricing.topUpPacks,
              currencyOverrides: pricing.currencyOverrides,
            };

      const res = await crmFetch("/api/admin/pricing", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save");
      setSavedPricing(data);
      setPricing((prev) =>
        prev
          ? section === "base"
            ? { ...data, currencyOverrides: prev.currencyOverrides }
            : { ...data, plans: prev.plans, topUpPacks: prev.topUpPacks }
          : data,
      );
      if (section === "base") setEditingBase(false);
      showToast(
        section === "base"
          ? "Base USD plans & packs saved"
          : "Regional currency pricing saved",
        "success",
      );
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Failed to save", "error");
    } finally {
      setSavingSection(null);
    }
  }

  async function refreshFxNow() {
    setRefreshingFx(true);
    try {
      const res = await crmFetch("/api/admin/pricing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "refreshFx" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to refresh FX");
      setPricing((prev) => (prev ? { ...prev, fx: data.fx } : prev));
      showToast(`FX rates refreshed (${data.fx?.source || "live"})`, "success");
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Failed to refresh FX", "error");
    } finally {
      setRefreshingFx(false);
    }
  }

  if (!pricing) {
    return (
      <div className="p-6 max-w-[1160px] mx-auto text-[13px] text-text3">
        Loading subscription plans…
      </div>
    );
  }

  const activeOverride: CurrencyOverride = pricing.currencyOverrides?.[selectedCurrency] ?? {
    currency: selectedCurrency,
    enabled: true,
    plans: {},
    topUpPacks: {},
  };

  const fxRate = pricing.fx?.rates?.[selectedCurrency];
  const hasFx = typeof fxRate === "number" && fxRate > 0;

  function patchOverride(updater: (cur: CurrencyOverride) => CurrencyOverride) {
    setPricing((prev) => {
      if (!prev) return prev;
      const current = prev.currencyOverrides?.[selectedCurrency] ?? {
        currency: selectedCurrency,
        enabled: true,
        plans: {},
        topUpPacks: {},
      };
      return {
        ...prev,
        currencyOverrides: {
          ...prev.currencyOverrides,
          [selectedCurrency]: updater(current),
        },
      };
    });
  }

  function fillWithCalculatedFx() {
    if (!pricing) return;
    const nextPlans: Partial<Record<PlanId, number>> = {};
    for (const pid of ["starter", "growth", "pro"] as PlanId[]) {
      nextPlans[pid] = calcFxDefault(pricing.plans[pid].priceUSD, selectedCurrency, pricing.fx?.rates);
    }
    const nextPacks: Record<string, number> = {};
    for (const pk of pricing.topUpPacks) {
      nextPacks[pk.id] = calcFxDefault(pk.priceUSD, selectedCurrency, pricing.fx?.rates);
    }
    patchOverride((cur) => ({ ...cur, enabled: true, plans: nextPlans, topUpPacks: nextPacks }));
  }

  return (
    <div className="p-6 max-w-[1160px] mx-auto flex flex-col gap-6">
      <PageHeader
        title="Subscription Plans & Regional Pricing"
        sub="Set canonical USD ($) plan & top-up prices, then search any world country or currency to customize regional pricing (auto-FX default, USD fallback)."
        action={
          <button
            type="button"
            onClick={refreshFxNow}
            disabled={refreshingFx}
            className="inline-flex items-center gap-1.5 rounded-lg border border-bg4 bg-bg2 px-3 py-2 text-[12px] font-semibold text-text2 cursor-pointer disabled:opacity-50"
          >
            <IconRefresh size={14} className={refreshingFx ? "animate-spin" : ""} />
            {refreshingFx ? "Refreshing…" : "Refresh FX rates"}
          </button>
        }
      />

      {/* Base USD Subscription Plans & Top-Up Packs */}
      <Card
        title="1. Base Subscription Plans & Top-Up Packs (Canonical USD $)"
        sub={
          editingBase
            ? "Editing base USD ($) plans & top-up packs. Save when finished."
            : "Read-only summary. Click Edit Base Plans to modify global USD prices or credits."
        }
        action={
          !editingBase ? (
            <button
              type="button"
              onClick={() => setEditingBase(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-bg4 bg-bg3 px-3 py-1.5 text-[12px] font-bold text-text cursor-pointer"
            >
              <IconPencil size={13} /> Edit Base Plans
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (savedPricing) {
                  setPricing((prev) =>
                    prev
                      ? { ...prev, plans: savedPricing.plans, topUpPacks: savedPricing.topUpPacks }
                      : prev,
                  );
                }
                setEditingBase(false);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-bg4 bg-bg2 px-3 py-1.5 text-[12px] font-semibold text-text2 cursor-pointer"
            >
              <IconX size={13} /> Cancel
            </button>
          )
        }
      >
        <div className="flex flex-col gap-5">
          {!editingBase ? (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                {PLAN_ORDER.map((id) => {
                  const p = pricing.plans[id];
                  return (
                    <div key={id} className="rounded-xl border border-bg4 bg-bg3/45 p-3.5 flex flex-col gap-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-text3">{id}</span>
                      <div className="text-[15px] font-bold text-text">{p.name}</div>
                      <div className="text-[20px] font-extrabold font-mono text-text">
                        ${p.priceUSD ?? 0}
                        <span className="text-[12px] font-normal text-text3"> / mo</span>
                      </div>
                      <div className="text-[12px] text-text2 font-mono">
                        {p.creditsPerMonth.toLocaleString("en-US")} CRD / mo
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="border-t border-bg4 pt-4">
                <p className="text-[12px] font-bold uppercase tracking-wider text-text3 m-0 mb-2.5">
                  Credit Top-Up Packs (Base USD $)
                </p>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {pricing.topUpPacks.map((pack) => (
                    <div key={pack.id} className="rounded-xl border border-bg4 bg-bg3/45 px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <span className="text-[13px] font-bold text-text font-mono">
                        +{pack.units.toLocaleString("en-US")} CRD
                      </span>
                      <span className="text-[14px] font-extrabold font-mono text-text">
                        ${pack.priceUSD ?? 1}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                {PLAN_ORDER.map((id) => {
                  const p = pricing.plans[id];
                  return (
                    <div key={id} className="rounded-xl border border-bg4 bg-bg3/50 p-3.5 flex flex-col gap-2.5">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-text3">{id}</span>
                      <label className="flex flex-col gap-1 text-[11.5px] text-text2">
                        Plan Name
                        <input
                          type="text"
                          className="form-input text-[12.5px] font-semibold"
                          value={p.name}
                          onChange={(e) =>
                            setPricing((prev) =>
                              prev ? { ...prev, plans: { ...prev.plans, [id]: { ...p, name: e.target.value } } } : prev,
                            )
                          }
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-[11.5px] text-text2">
                        Base Price (USD $ / month)
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          className="form-input text-[13px] font-mono"
                          value={p.priceUSD ?? 0}
                          onChange={(e) => {
                            const n = Math.max(0, Number(e.target.value) || 0);
                            setPricing((prev) =>
                              prev ? { ...prev, plans: { ...prev.plans, [id]: { ...p, priceUSD: n } } } : prev,
                            );
                          }}
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-[11.5px] text-text2">
                        Monthly Credits (CRD)
                        <input
                          type="number"
                          min={0}
                          step={50}
                          className="form-input text-[13px] font-mono"
                          value={p.creditsPerMonth}
                          onChange={(e) => {
                            const n = Math.max(0, Math.round(Number(e.target.value) || 0));
                            setPricing((prev) =>
                              prev ? { ...prev, plans: { ...prev.plans, [id]: { ...p, creditsPerMonth: n } } } : prev,
                            );
                          }}
                        />
                      </label>
                    </div>
                  );
                })}
              </div>

              <div className="border-t border-bg4 pt-4">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-[12px] font-bold uppercase tracking-wider text-text3 m-0">
                    Credit Top-Up Packs (Base USD $)
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      setPricing((prev) =>
                        prev
                          ? {
                              ...prev,
                              topUpPacks: [
                                ...prev.topUpPacks,
                                { id: `credits-${Date.now().toString().slice(-4)}`, units: 1000, priceUSD: 5, priceINR: 425 },
                              ],
                            }
                          : prev,
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-bg4 bg-bg3 px-2.5 py-1 text-[11.5px] font-semibold text-text2 cursor-pointer"
                  >
                    <IconPlus size={13} /> Add Pack
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {pricing.topUpPacks.map((pack, idx) => (
                    <div key={pack.id} className="rounded-xl border border-bg4 bg-bg3/50 p-3 flex items-center gap-2">
                      <label className="flex-1 flex flex-col gap-1 text-[11px] text-text2">
                        Credits (CRD)
                        <input
                          type="number"
                          min={1}
                          className="form-input text-[12.5px] font-mono"
                          value={pack.units}
                          onChange={(e) => {
                            const n = Math.max(1, Math.round(Number(e.target.value) || 1));
                            setPricing((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    topUpPacks: prev.topUpPacks.map((x, i) => (i === idx ? { ...x, units: n } : x)),
                                  }
                                : prev,
                            );
                          }}
                        />
                      </label>
                      <label className="flex-1 flex flex-col gap-1 text-[11px] text-text2">
                        Price (USD $)
                        <input
                          type="number"
                          min={0.5}
                          step="0.01"
                          className="form-input text-[12.5px] font-mono"
                          value={pack.priceUSD ?? 1}
                          onChange={(e) => {
                            const n = Math.max(0.5, Number(e.target.value) || 1);
                            setPricing((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    topUpPacks: prev.topUpPacks.map((x, i) => (i === idx ? { ...x, priceUSD: n } : x)),
                                  }
                                : prev,
                            );
                          }}
                        />
                      </label>
                      {pricing.topUpPacks.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setPricing((prev) =>
                              prev
                                ? { ...prev, topUpPacks: prev.topUpPacks.filter((_, i) => i !== idx) }
                                : prev,
                            )
                          }
                          className="mt-4 p-1.5 rounded-md border border-bg4 bg-bg2 text-red-400 cursor-pointer"
                        >
                          <IconTrash size={13} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {isBaseDirty && (
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-bg4">
                  <button
                    type="button"
                    onClick={() => saveSection("base")}
                    disabled={savingSection !== null}
                    className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-[12.5px] font-bold text-white border-none cursor-pointer disabled:opacity-50"
                    style={{ background: "var(--color-primary)" }}
                  >
                    <IconCheck size={14} />
                    {savingSection === "base" ? "Saving Base Plans…" : "Save Base Plans"}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </Card>

      {/* Searchable World Currency & Country Regional Pricing */}
      <Card
        title="2. Regional Currency & Country Pricing"
        sub="Search any country or currency below to configure custom pricing. Unconfigured currencies auto-convert from USD."
      >
        <div className="flex flex-col gap-4">
          {/* Direct inline search bar to find or add ANY world country/currency */}
          <div ref={searchContainerRef} className="relative">
            <div className="flex items-center gap-2.5 rounded-xl border border-bg4 bg-bg3/70 px-3.5 py-2.5 focus-within:border-[var(--color-primary)]">
              <IconSearch size={17} className="text-text3 shrink-0" />
              <input
                type="text"
                placeholder="Search any country or currency to configure (e.g. Nepal, China, India, Euro, Germany, NPR, RUB)…"
                value={searchQuery}
                onFocus={() => setDropdownOpen(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setDropdownOpen(true);
                }}
                className="w-full bg-transparent text-[13.5px] text-text outline-none placeholder:text-text3"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setDropdownOpen(true);
                  }}
                  className="p-1 rounded-md text-text3 hover:text-text bg-transparent border-none cursor-pointer"
                  title="Clear search"
                >
                  <IconX size={15} />
                </button>
              )}
              <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-bg2 border border-bg4 px-2.5 py-0.5 text-[11px] font-semibold text-text2 shrink-0">
                <IconWorld size={12} /> {filteredCurrencies.length} currencies
              </span>
            </div>

            {dropdownOpen && (
              <div className="absolute left-0 right-0 z-40 mt-1.5 rounded-xl border border-bg4 bg-bg2 shadow-2xl overflow-hidden">
                <div className="px-3.5 py-2 border-b border-bg4 bg-bg3/50 flex items-center justify-between text-[11px] font-semibold text-text3">
                  <span>
                    {searchQuery.trim()
                      ? `${filteredCurrencies.length} matching currencies`
                      : `All world currencies (${filteredCurrencies.length}) — click any to configure`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setDropdownOpen(false)}
                    className="text-text3 hover:text-text bg-transparent border-none cursor-pointer text-[11px] font-semibold"
                  >
                    Close
                  </button>
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-bg4/60">
                  {filteredCurrencies.length === 0 ? (
                    <div className="p-5 text-center text-[12.5px] text-text3">
                      No currency or country matched &ldquo;{searchQuery}&rdquo;.
                    </div>
                  ) : (
                    filteredCurrencies.map((c) => {
                      const ov = pricing.currencyOverrides?.[c.code];
                      const rate = pricing.fx?.rates?.[c.code];
                      const active = selectedCurrency === c.code;
                      return (
                        <button
                          key={c.code}
                          type="button"
                          onClick={() => {
                            setPricing((prev) => {
                              if (!prev || prev.currencyOverrides?.[c.code]) return prev;
                              return {
                                ...prev,
                                currencyOverrides: {
                                  ...prev.currencyOverrides,
                                  [c.code]: { currency: c.code, enabled: true, plans: {}, topUpPacks: {} },
                                },
                              };
                            });
                            setSelectedCurrency(c.code);
                            setSearchQuery("");
                            setDropdownOpen(false);
                          }}
                          className="w-full px-4 py-2.5 text-left flex items-center justify-between gap-3 cursor-pointer transition-colors"
                          style={{
                            background: active ? "rgba(31,122,58,0.08)" : "transparent",
                          }}
                        >
                          <div className="min-w-0">
                            <div className="text-[13px] font-bold text-text">
                              {c.code} ({c.symbol}) <span className="font-normal text-text2">— {c.name}</span>
                            </div>
                            <div className="text-[11px] text-text3 truncate">
                              {c.countries.length > 0
                                ? `Applies to: ${c.countries.join(", ")}`
                                : "ISO-4217 currency"}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            {ov ? (
                              <span
                                className="text-[11px] font-semibold px-2 py-0.5 rounded-full"
                                style={{
                                  background: ov.enabled ? "rgba(16,185,129,0.14)" : "rgba(148,163,184,0.18)",
                                  color: ov.enabled ? "#059669" : "#64748b",
                                }}
                              >
                                {ov.enabled ? "Configured" : "USD Fallback"}
                              </span>
                            ) : rate ? (
                              <span className="text-[11px] font-mono text-text3">1 USD ≈ {rate.toFixed(2)}</span>
                            ) : (
                              <span className="text-[11px] text-text3">USD fallback</span>
                            )}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Master-detail layout: scalable sidebar for 100+ configured currencies + editor */}
          {(() => {
            const configuredList = Object.values(pricing.currencyOverrides ?? {});
            const fq = configuredFilter.trim().toLowerCase();
            const shownConfigured = configuredList.filter((ov) => {
              if (!fq) return true;
              const meta = metaByCode.get(ov.currency);
              return (
                ov.currency.toLowerCase().includes(fq)
                || (meta?.name.toLowerCase().includes(fq) ?? false)
                || (meta?.countries.some((ct) => ct.toLowerCase().includes(fq)) ?? false)
              );
            });
            return (
              <div className="grid grid-cols-1 lg:grid-cols-[270px_minmax(0,1fr)] gap-4 items-start">
                {/* Left scalable configured list */}
                <div className="rounded-xl border border-bg4 bg-bg3/35 overflow-hidden flex flex-col">
                  <div className="px-3 py-2.5 border-b border-bg4 flex items-center justify-between gap-2 bg-bg3/60">
                    <span className="text-[11.5px] font-bold uppercase tracking-wider text-text2">
                      Configured ({configuredList.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setDropdownOpen(true);
                        searchContainerRef.current?.querySelector("input")?.focus();
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-bg4 bg-bg2 px-2 py-0.5 text-[11px] font-semibold text-text cursor-pointer"
                    >
                      <IconPlus size={12} /> Add new
                    </button>
                  </div>

                  {configuredList.length > 4 && (
                    <div className="p-2 border-b border-bg4 bg-bg2/60">
                      <div className="flex items-center gap-1.5 rounded-lg border border-bg4 bg-bg2 px-2.5 py-1">
                        <IconSearch size={13} className="text-text3 shrink-0" />
                        <input
                          type="text"
                          placeholder="Filter configured…"
                          value={configuredFilter}
                          onChange={(e) => setConfiguredFilter(e.target.value)}
                          className="w-full bg-transparent text-[12px] text-text outline-none"
                        />
                      </div>
                    </div>
                  )}

                  <div className="max-h-[340px] overflow-y-auto divide-y divide-bg4/60">
                    {shownConfigured.length === 0 ? (
                      <div className="p-4 text-[12px] text-text3 text-center">
                        {configuredList.length === 0
                          ? "No custom overrides yet. Search above to configure a country."
                          : "No match in configured list."}
                      </div>
                    ) : (
                      shownConfigured.map((ov) => {
                        const meta = metaByCode.get(ov.currency);
                        const active = selectedCurrency === ov.currency;
                        const hasCustom =
                          Object.keys(ov.plans ?? {}).length > 0
                          || Object.keys(ov.topUpPacks ?? {}).length > 0;
                        const badgeLabel = !ov.enabled ? "USD" : hasCustom ? "Custom" : "Auto FX";
                        return (
                          <button
                            key={ov.currency}
                            type="button"
                            onClick={() => {
                              setSelectedCurrency(ov.currency);
                              setDropdownOpen(false);
                            }}
                            className="w-full px-3 py-2.5 text-left flex items-center justify-between gap-2 cursor-pointer transition-colors"
                            style={{
                              background: active ? "rgba(31,122,58,0.10)" : "transparent",
                              borderLeft: active ? "3px solid var(--color-primary)" : "3px solid transparent",
                            }}
                          >
                            <div className="min-w-0">
                              <div className="text-[12.5px] font-bold text-text truncate">
                                {ov.currency} ({meta?.symbol ?? getCurrencySymbol(ov.currency)})
                                {meta ? <span className="font-normal text-text2"> · {meta.name}</span> : null}
                              </div>
                              <div className="text-[11px] text-text3 truncate">
                                {meta && meta.countries.length > 0
                                  ? meta.countries.slice(0, 3).join(", ") + (meta.countries.length > 3 ? ` +${meta.countries.length - 3}` : "")
                                  : "Regional rule"}
                              </div>
                            </div>
                            <span
                              className="text-[10.5px] font-semibold px-1.5 py-0.5 rounded shrink-0"
                              style={{
                                background: !ov.enabled
                                  ? "rgba(148,163,184,0.18)"
                                  : hasCustom
                                    ? "rgba(16,185,129,0.14)"
                                    : "rgba(59,130,246,0.14)",
                                color: !ov.enabled ? "#64748b" : hasCustom ? "#059669" : "#2563eb",
                              }}
                            >
                              {badgeLabel}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Right price editor for selected currency */}
                <div className="rounded-xl border border-bg4 bg-bg3/40 p-4 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-[14px] font-bold text-text m-0">
                  {selectedMeta.code} ({selectedMeta.symbol}) — {selectedMeta.name}
                </h4>
                <p className="text-[11.5px] text-text3 m-0 mt-0.5">
                  {selectedMeta.countries.length > 0
                    ? `Applies to countries: ${selectedMeta.countries.join(", ")}`
                    : "Applies to visitors using this currency."}
                  {" · "}
                  {hasFx
                    ? `Live FX: 1 USD = ${fxRate.toFixed(2)} ${selectedCurrency} (${pricing.fx?.source})`
                    : "No FX rate available — falls back to USD ($)"}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={fillWithCalculatedFx}
                  disabled={!hasFx}
                  className="rounded-lg border border-bg4 bg-bg2 px-2.5 py-1.5 text-[11.5px] font-semibold text-text2 cursor-pointer disabled:opacity-40"
                >
                  Fill with calculated FX
                </button>
                <label className="inline-flex items-center gap-2 text-[12px] font-semibold text-text2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activeOverride.enabled}
                    onChange={(e) => {
                      const enabled = e.target.checked;
                      patchOverride((cur) => ({ ...cur, enabled }));
                    }}
                  />
                  {activeOverride.enabled ? "Regional Currency Enabled" : "Disabled (Fallback to USD)"}
                </label>
                {pricing.currencyOverrides?.[selectedCurrency] && selectedCurrency !== "INR" && (
                  <button
                    type="button"
                    onClick={() =>
                      setPricing((prev) => {
                        if (!prev) return prev;
                        const next = { ...prev.currencyOverrides };
                        delete next[selectedCurrency];
                        return { ...prev, currencyOverrides: next };
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-bg4 bg-bg2 px-2.5 py-1.5 text-[11.5px] text-red-400 cursor-pointer"
                  >
                    <IconTrash size={12} /> Reset to Auto FX
                  </button>
                )}
              </div>
            </div>

            {activeOverride.enabled ? (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {(["starter", "growth", "pro"] as PlanId[]).map((pid) => {
                    const usd = pricing.plans[pid].priceUSD;
                    const fxDefault = calcFxDefault(usd, selectedCurrency, pricing.fx?.rates);
                    const val = activeOverride.plans?.[pid];
                    return (
                      <label key={pid} className="rounded-lg border border-bg4 bg-bg2 p-3 flex flex-col gap-1">
                        <span className="text-[12px] font-bold text-text">
                          {pricing.plans[pid].name} ({selectedMeta.symbol} {selectedCurrency})
                        </span>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          placeholder={hasFx ? `Auto: ${selectedMeta.symbol}${fxDefault}` : `Fallback: $${usd} USD`}
                          value={val ?? ""}
                          onChange={(e) => {
                            const raw = e.target.value;
                            patchOverride((cur) => {
                              const nextPlans = { ...(cur.plans ?? {}) };
                              if (raw === "") delete nextPlans[pid];
                              else nextPlans[pid] = Math.max(0, Number(raw) || 0);
                              return { ...cur, plans: nextPlans };
                            });
                          }}
                          className="form-input text-[13px] font-mono"
                        />
                        <span className="text-[11px] text-text3">
                          {hasFx
                            ? `Calculated: ${selectedMeta.symbol}${fxDefault.toLocaleString("en-US")} (${selectedCurrency}) · Base: $${usd} USD`
                            : `Fallback: $${usd} USD`}
                        </span>
                      </label>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {pricing.topUpPacks.map((pk) => {
                    const fxDefault = calcFxDefault(pk.priceUSD, selectedCurrency, pricing.fx?.rates);
                    const val = activeOverride.topUpPacks?.[pk.id];
                    return (
                      <label key={pk.id} className="rounded-lg border border-bg4 bg-bg2 p-3 flex flex-col gap-1">
                        <span className="text-[12px] font-bold text-text">
                          +{pk.units.toLocaleString("en-US")} CRD Pack ({selectedMeta.symbol} {selectedCurrency})
                        </span>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          placeholder={hasFx ? `Auto: ${selectedMeta.symbol}${fxDefault}` : `Fallback: $${pk.priceUSD} USD`}
                          value={val ?? ""}
                          onChange={(e) => {
                            const raw = e.target.value;
                            patchOverride((cur) => {
                              const nextPacks = { ...(cur.topUpPacks ?? {}) };
                              if (raw === "") delete nextPacks[pk.id];
                              else nextPacks[pk.id] = Math.max(0, Number(raw) || 0);
                              return { ...cur, topUpPacks: nextPacks };
                            });
                          }}
                          className="form-input text-[13px] font-mono"
                        />
                        <span className="text-[11px] text-text3">
                          {hasFx
                            ? `Calculated: ${selectedMeta.symbol}${fxDefault.toLocaleString("en-US")} (${selectedCurrency}) · Base: $${pk.priceUSD} USD`
                            : `Fallback: $${pk.priceUSD} USD`}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </>
            ) : (
              <p className="text-[12.5px] text-text3 m-0">
                Localization is disabled for <strong>{selectedCurrency}</strong>. Visitors from these countries will see prices in <strong>USD ($)</strong>.
              </p>
            )}
                </div>
              </div>
            );
          })()}

          {isRegionalDirty && (
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-bg4">
              <button
                type="button"
                onClick={() => {
                  if (savedPricing) {
                    setPricing((prev) =>
                      prev ? { ...prev, currencyOverrides: savedPricing.currencyOverrides } : prev,
                    );
                    if (!savedPricing.currencyOverrides?.[selectedCurrency]) {
                      setSelectedCurrency("INR");
                    }
                  }
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-bg4 bg-bg2 px-3 py-2 text-[12px] font-semibold text-text2 cursor-pointer"
              >
                <IconX size={13} /> Discard
              </button>
              <button
                type="button"
                onClick={() => saveSection("regional")}
                disabled={savingSection !== null}
                className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-[12.5px] font-bold text-white border-none cursor-pointer disabled:opacity-50 shadow-sm"
                style={{ background: "var(--color-primary)" }}
              >
                <IconCheck size={14} />
                {savingSection === "regional" ? "Saving Regional Pricing…" : "Save Regional Pricing"}
              </button>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
