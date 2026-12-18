import { PlatformConfig } from "@/infrastructure/db/models/PlatformConfig";
import { CREDIT_RATES, type CreditAction, type UsageCreditField } from "@/shared/lib/credits";
import { PLANS, type PlanId } from "@/shared/lib/plans";
import { TOPUP_PACKS } from "@/shared/lib/topups";
import { convertFromUsd, DEFAULT_FX_RATES } from "@/modules/billing/application/fx.service";

export interface DynamicPlanConfig {
  name: string;
  /** Canonical base price in USD */
  priceUSD: number;
  /** Legacy/India INR price (kept in sync with INR override) */
  priceINR: number;
  creditsPerMonth: number;
}

export interface DynamicTopUpPack {
  id: string;
  units: number;
  /** Canonical base price in USD */
  priceUSD: number;
  priceINR: number;
}

export interface CurrencyOverride {
  currency: string;
  /** If false, this currency falls back to USD instead of local conversion */
  enabled: boolean;
  /** Custom PPP prices per plan in this currency */
  plans?: Partial<Record<PlanId, number>>;
  /** Custom PPP prices per pack id in this currency */
  topUpPacks?: Record<string, number>;
}

export interface PricingConfig {
  baseCurrency: "USD";
  creditRates: Record<CreditAction, number>;
  plans: Record<PlanId, DynamicPlanConfig>;
  topUpPacks: DynamicTopUpPack[];
  /** Per-currency PPP overrides configured by Admin (e.g. INR -> 999 / 2499 / 4999) */
  currencyOverrides: Record<string, CurrencyOverride>;
  updatedAt?: string;
}

export interface ResolvedPricingView {
  baseCurrency: "USD";
  displayCurrency: string;
  source: "override" | "converted" | "base";
  creditRates: Record<CreditAction, number>;
  plans: Record<PlanId, { name: string; price: number; priceUSD: number; currency: string; creditsPerMonth: number }>;
  topUpPacks: { id: string; units: number; price: number; priceUSD: number; currency: string }[];
  availableCurrencies: string[];
}

const CONFIG_KEY = "pricingConfig";
const CACHE_TTL_MS = 60_000;

let cache: { at: number; value: PricingConfig } | null = null;

const DEFAULT_USD_PLANS: Record<PlanId, number> = {
  free: 0,
  starter: 12,
  growth: 29,
  pro: 59,
};

const DEFAULT_USD_PACKS: Record<string, number> = {
  "credits-500": 6,
  "credits-2000": 21,
  "credits-10000": 95,
};

export function defaultPricingConfig(): PricingConfig {
  return {
    baseCurrency: "USD",
    creditRates: { ...CREDIT_RATES },
    plans: {
      free: { name: PLANS.free.name, priceUSD: DEFAULT_USD_PLANS.free, priceINR: PLANS.free.priceINR, creditsPerMonth: PLANS.free.creditsPerMonth },
      starter: { name: PLANS.starter.name, priceUSD: DEFAULT_USD_PLANS.starter, priceINR: PLANS.starter.priceINR, creditsPerMonth: PLANS.starter.creditsPerMonth },
      growth: { name: PLANS.growth.name, priceUSD: DEFAULT_USD_PLANS.growth, priceINR: PLANS.growth.priceINR, creditsPerMonth: PLANS.growth.creditsPerMonth },
      pro: { name: PLANS.pro.name, priceUSD: DEFAULT_USD_PLANS.pro, priceINR: PLANS.pro.priceINR, creditsPerMonth: PLANS.pro.creditsPerMonth },
    },
    topUpPacks: TOPUP_PACKS.map((p) => ({
      id: p.id,
      units: p.units,
      priceUSD: DEFAULT_USD_PACKS[p.id] ?? Math.max(1, Math.round(p.priceINR / DEFAULT_FX_RATES.INR)),
      priceINR: p.priceINR,
    })),
    currencyOverrides: {
      INR: {
        currency: "INR",
        enabled: true,
        plans: {
          free: PLANS.free.priceINR,
          starter: PLANS.starter.priceINR,
          growth: PLANS.growth.priceINR,
          pro: PLANS.pro.priceINR,
        },
        topUpPacks: {
          "credits-500": 499,
          "credits-2000": 1799,
          "credits-10000": 7999,
        },
      },
    },
  };
}

function num(v: unknown, fallback: number, min = 0): number {
  const n = Number(v);
  return Number.isFinite(n) && n >= min ? n : fallback;
}

function sanitize(raw: unknown): PricingConfig {
  const def = defaultPricingConfig();
  if (!raw || typeof raw !== "object") return def;
  const r = raw as Partial<PricingConfig>;

  const creditRates: Record<CreditAction, number> = {
    callMinute: num(r.creditRates?.callMinute, def.creditRates.callMinute, 0),
    whatsappMessage: num(r.creditRates?.whatsappMessage, def.creditRates.whatsappMessage, 0),
    email: num(r.creditRates?.email, def.creditRates.email, 0),
    sms: num(r.creditRates?.sms, def.creditRates.sms, 0),
    lead: num(r.creditRates?.lead, def.creditRates.lead, 0),
    assistant1k: num(r.creditRates?.assistant1k, def.creditRates.assistant1k, 0),
  };

  const plans = { ...def.plans };
  for (const id of ["free", "starter", "growth", "pro"] as PlanId[]) {
    const src = r.plans?.[id];
    if (src && typeof src === "object") {
      const priceINR = num(src.priceINR, def.plans[id].priceINR, 0);
      const priceUSD = num(src.priceUSD, def.plans[id].priceUSD, 0);
      plans[id] = {
        name: typeof src.name === "string" && src.name.trim() ? src.name.trim() : def.plans[id].name,
        priceUSD,
        priceINR,
        creditsPerMonth: Math.round(num(src.creditsPerMonth, def.plans[id].creditsPerMonth, 0)),
      };
    }
  }

  let topUpPacks = def.topUpPacks;
  if (Array.isArray(r.topUpPacks) && r.topUpPacks.length > 0) {
    const cleaned = r.topUpPacks
      .map((p, idx) => {
        const units = Math.round(num(p?.units, 0, 1));
        const priceINR = Math.round(num(p?.priceINR, 0, 1));
        const priceUSD = num(p?.priceUSD, Math.max(1, Math.round((priceINR / DEFAULT_FX_RATES.INR) * 100) / 100), 0.5);
        return {
          id: typeof p?.id === "string" && p.id.trim() ? p.id.trim() : `credits-pack-${idx + 1}`,
          units,
          priceUSD,
          priceINR: priceINR || Math.round(priceUSD * DEFAULT_FX_RATES.INR),
        };
      })
      .filter((p) => p.units > 0 && (p.priceUSD > 0 || p.priceINR > 0))
      .slice(0, 8);
    if (cleaned.length > 0) topUpPacks = cleaned;
  }

  const currencyOverrides: Record<string, CurrencyOverride> = { ...def.currencyOverrides };
  if (r.currencyOverrides && typeof r.currencyOverrides === "object") {
    for (const [rawCode, ov] of Object.entries(r.currencyOverrides)) {
      const code = rawCode.trim().toUpperCase();
      if (!code || code === "USD" || !ov || typeof ov !== "object") continue;
      const cleanPlans: Partial<Record<PlanId, number>> = {};
      if (ov.plans && typeof ov.plans === "object") {
        for (const id of ["free", "starter", "growth", "pro"] as PlanId[]) {
          const val = (ov.plans as Record<string, unknown>)[id];
          if (typeof val === "number" && Number.isFinite(val) && val >= 0) cleanPlans[id] = val;
        }
      }
      const cleanPacks: Record<string, number> = {};
      if (ov.topUpPacks && typeof ov.topUpPacks === "object") {
        for (const [pid, val] of Object.entries(ov.topUpPacks)) {
          if (typeof val === "number" && Number.isFinite(val) && val > 0) cleanPacks[pid] = val;
        }
      }
      currencyOverrides[code] = {
        currency: code,
        enabled: ov.enabled !== false,
        plans: cleanPlans,
        topUpPacks: cleanPacks,
      };
    }
  }

  return {
    baseCurrency: "USD",
    creditRates,
    plans,
    topUpPacks,
    currencyOverrides,
    updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : undefined,
  };
}

/**
 * 3-tier price resolution:
 *  1) Admin override for `targetCurrency` (if enabled)
 *  2) Auto-convert from base USD using `fxRates` (unless override explicitly disabled)
 *  3) Fallback to base USD
 */
export function resolveLocalizedPricing(
  config: PricingConfig,
  fxRates: Record<string, number>,
  targetCurrency?: string | null,
): ResolvedPricingView {
  const requested = (targetCurrency || "USD").trim().toUpperCase();
  const override = config.currencyOverrides?.[requested];

  // Explicitly disabled by admin -> show USD
  const blocked = requested !== "USD" && override?.enabled === false;
  const hasRate = requested === "USD" || (typeof fxRates[requested] === "number" && fxRates[requested] > 0);
  const displayCurrency = blocked || !hasRate ? "USD" : requested;

  const isOverride = displayCurrency !== "USD" && override?.enabled === true;
  const hasCustomValues = isOverride && (
    Object.keys(override?.plans ?? {}).length > 0
    || Object.keys(override?.topUpPacks ?? {}).length > 0
  );
  const source: ResolvedPricingView["source"] =
    displayCurrency === "USD" ? "base" : hasCustomValues ? "override" : "converted";

  const plans = {} as ResolvedPricingView["plans"];
  for (const id of ["free", "starter", "growth", "pro"] as PlanId[]) {
    const p = config.plans[id];
    const ovPrice = isOverride ? override?.plans?.[id] : undefined;
    const price =
      typeof ovPrice === "number"
        ? ovPrice
        : displayCurrency === "USD"
          ? p.priceUSD
          : convertFromUsd(p.priceUSD, displayCurrency, fxRates);
    plans[id] = {
      name: p.name,
      price,
      priceUSD: p.priceUSD,
      currency: displayCurrency,
      creditsPerMonth: p.creditsPerMonth,
    };
  }

  const topUpPacks = config.topUpPacks.map((pk) => {
    const ovPrice = isOverride ? override?.topUpPacks?.[pk.id] : undefined;
    const price =
      typeof ovPrice === "number"
        ? ovPrice
        : displayCurrency === "USD"
          ? pk.priceUSD
          : convertFromUsd(pk.priceUSD, displayCurrency, fxRates);
    return {
      id: pk.id,
      units: pk.units,
      price,
      priceUSD: pk.priceUSD,
      currency: displayCurrency,
    };
  });

  const enabledOverrides = Object.values(config.currencyOverrides)
    .filter((o) => o.enabled)
    .map((o) => o.currency);
  const availableCurrencies = Array.from(new Set([
    "USD",
    displayCurrency,
    ...enabledOverrides,
    ...Object.keys(fxRates).filter((c) => ["USD", "INR", "EUR", "GBP", "AED", "SGD", "AUD", "CAD", "BRL", "RUB", "NGN", "JPY", "CNY", "NPR"].includes(c)),
  ])).filter((c) => c === "USD" || config.currencyOverrides?.[c]?.enabled !== false);

  return {
    baseCurrency: "USD",
    displayCurrency,
    source,
    creditRates: config.creditRates,
    plans,
    topUpPacks,
    availableCurrencies,
  };
}

export async function getPricingConfig(): Promise<PricingConfig> {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.value;
  try {
    const row = await PlatformConfig.findOne({ key: CONFIG_KEY }).lean();
    const parsed = row?.value ? sanitize(JSON.parse(row.value)) : defaultPricingConfig();
    cache = { at: Date.now(), value: parsed };
    return parsed;
  } catch {
    return defaultPricingConfig();
  }
}

export async function savePricingConfig(input: unknown): Promise<PricingConfig> {
  const next = sanitize(input);
  next.updatedAt = new Date().toISOString();
  await PlatformConfig.findOneAndUpdate(
    { key: CONFIG_KEY },
    { $set: { value: JSON.stringify(next) } },
    { upsert: true, new: true },
  );
  cache = { at: Date.now(), value: next };
  return next;
}

export function clearPricingConfigCache() {
  cache = null;
}

export function creditsForWithRates(
  field: UsageCreditField,
  amount: number,
  rates: Record<CreditAction, number>,
): number {
  const n = Math.max(0, Number(amount) || 0);
  if (n <= 0) return 0;
  switch (field) {
    case "callsMade":
      return Math.ceil(n) * rates.callMinute;
    case "messagesSent":
      return Math.ceil(n) * rates.whatsappMessage;
    case "emailsSent":
      return Math.ceil(n) * rates.email;
    case "smsSent":
      return Math.ceil(n) * rates.sms;
    case "leadsScraped":
      return Math.ceil(n) * rates.lead;
    case "assistantTokens":
      return Math.ceil(n / 1000) * rates.assistant1k;
    default:
      return 0;
  }
}
