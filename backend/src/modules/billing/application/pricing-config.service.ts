import { PlatformConfig } from "@/infrastructure/db/models/PlatformConfig";
import { CREDIT_RATES, type CreditAction, type UsageCreditField } from "@/shared/lib/credits";
import { PLANS, type PlanId } from "@/shared/lib/plans";
import { TOPUP_PACKS } from "@/shared/lib/topups";

export interface DynamicPlanConfig {
  name: string;
  priceINR: number;
  creditsPerMonth: number;
}

export interface DynamicTopUpPack {
  id: string;
  units: number;
  priceINR: number;
}

export interface PricingConfig {
  creditRates: Record<CreditAction, number>;
  plans: Record<PlanId, DynamicPlanConfig>;
  topUpPacks: DynamicTopUpPack[];
  updatedAt?: string;
}

const CONFIG_KEY = "pricingConfig";
const CACHE_TTL_MS = 60_000;

let cache: { at: number; value: PricingConfig } | null = null;

export function defaultPricingConfig(): PricingConfig {
  return {
    creditRates: { ...CREDIT_RATES },
    plans: {
      free: { name: PLANS.free.name, priceINR: PLANS.free.priceINR, creditsPerMonth: PLANS.free.creditsPerMonth },
      starter: { name: PLANS.starter.name, priceINR: PLANS.starter.priceINR, creditsPerMonth: PLANS.starter.creditsPerMonth },
      growth: { name: PLANS.growth.name, priceINR: PLANS.growth.priceINR, creditsPerMonth: PLANS.growth.creditsPerMonth },
      pro: { name: PLANS.pro.name, priceINR: PLANS.pro.priceINR, creditsPerMonth: PLANS.pro.creditsPerMonth },
    },
    topUpPacks: TOPUP_PACKS.map((p) => ({ id: p.id, units: p.units, priceINR: p.priceINR })),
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
      plans[id] = {
        name: typeof src.name === "string" && src.name.trim() ? src.name.trim() : def.plans[id].name,
        priceINR: num(src.priceINR, def.plans[id].priceINR, 0),
        creditsPerMonth: Math.round(num(src.creditsPerMonth, def.plans[id].creditsPerMonth, 0)),
      };
    }
  }

  let topUpPacks = def.topUpPacks;
  if (Array.isArray(r.topUpPacks) && r.topUpPacks.length > 0) {
    const cleaned = r.topUpPacks
      .map((p, idx) => ({
        id: typeof p?.id === "string" && p.id.trim() ? p.id.trim() : `credits-pack-${idx + 1}`,
        units: Math.round(num(p?.units, 0, 1)),
        priceINR: Math.round(num(p?.priceINR, 0, 1)),
      }))
      .filter((p) => p.units > 0 && p.priceINR > 0)
      .slice(0, 8);
    if (cleaned.length > 0) topUpPacks = cleaned;
  }

  return {
    creditRates,
    plans,
    topUpPacks,
    updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : undefined,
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
