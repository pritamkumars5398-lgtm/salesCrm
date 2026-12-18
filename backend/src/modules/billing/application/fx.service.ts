import { PlatformConfig } from "@/infrastructure/db/models/PlatformConfig";

export interface FxRatesSnapshot {
  base: "USD";
  rates: Record<string, number>;
  updatedAt: string;
  source: "live" | "cache" | "fallback";
}

const FX_CONFIG_KEY = "fxRates";
const FX_TTL_MS = 24 * 60 * 60 * 1000; // Refresh once per day (24 hours)

export const DEFAULT_FX_RATES: Record<string, number> = {
  USD: 1,
  INR: 85,
  EUR: 0.92,
  GBP: 0.79,
  AED: 3.67,
  SGD: 1.34,
  AUD: 1.54,
  CAD: 1.38,
  BRL: 5.8,
  RUB: 95,
  NGN: 1600,
  JPY: 153,
  CNY: 7.25,
  NPR: 136,
};

export const SUPPORTED_CURRENCIES: { code: string; symbol: string; name: string; country: string }[] = [
  { code: "USD", symbol: "$", name: "US Dollar", country: "US" },
  { code: "INR", symbol: "₹", name: "Indian Rupee", country: "IN" },
  { code: "EUR", symbol: "€", name: "Euro", country: "EU" },
  { code: "GBP", symbol: "£", name: "British Pound", country: "GB" },
  { code: "AED", symbol: "AED", name: "UAE Dirham", country: "AE" },
  { code: "SGD", symbol: "S$", name: "Singapore Dollar", country: "SG" },
  { code: "AUD", symbol: "A$", name: "Australian Dollar", country: "AU" },
  { code: "CAD", symbol: "C$", name: "Canadian Dollar", country: "CA" },
  { code: "BRL", symbol: "R$", name: "Brazilian Real", country: "BR" },
  { code: "RUB", symbol: "₽", name: "Russian Ruble", country: "RU" },
  { code: "NGN", symbol: "₦", name: "Nigerian Naira", country: "NG" },
  { code: "JPY", symbol: "¥", name: "Japanese Yen", country: "JP" },
  { code: "CNY", symbol: "¥", name: "Chinese Yuan", country: "CN" },
  { code: "NPR", symbol: "रू", name: "Nepalese Rupee", country: "NP" },
];

const ZERO_DECIMAL_CURRENCIES = new Set([
  "INR", "NPR", "PKR", "BDT", "LKR", "JPY", "KRW", "IDR", "VND", "NGN", "RUB", "KES", "HUF", "CLP", "COP",
]);

let memoryCache: { at: number; snap: FxRatesSnapshot } | null = null;

export function roundCurrencyAmount(amount: number, currency: string): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  if (ZERO_DECIMAL_CURRENCIES.has(currency.toUpperCase())) {
    return Math.round(amount);
  }
  return Math.round(amount * 100) / 100;
}

export function convertFromUsd(amountUsd: number, currency: string, rates: Record<string, number>): number {
  const code = currency.toUpperCase();
  if (code === "USD") return roundCurrencyAmount(amountUsd, "USD");
  const rate = rates[code] ?? DEFAULT_FX_RATES[code];
  if (!rate || rate <= 0) return roundCurrencyAmount(amountUsd, "USD");
  return roundCurrencyAmount(amountUsd * rate, code);
}

/** Fetch live USD-based rates from open.er-api.com (no API key needed) and persist to MongoDB. */
export async function refreshFxRates(): Promise<FxRatesSnapshot> {
  try {
    const res = await fetch("https://open.er-api.com/v6/latest/USD", {
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { result?: string; rates?: Record<string, number> };
    if (data?.rates && typeof data.rates.INR === "number") {
      const merged: Record<string, number> = { ...DEFAULT_FX_RATES };
      for (const [k, v] of Object.entries(data.rates)) {
        if (typeof v === "number" && Number.isFinite(v) && v > 0) merged[k.toUpperCase()] = v;
      }
      merged.USD = 1;
      const snap: FxRatesSnapshot = {
        base: "USD",
        rates: merged,
        updatedAt: new Date().toISOString(),
        source: "live",
      };
      await PlatformConfig.findOneAndUpdate(
        { key: FX_CONFIG_KEY },
        { $set: { value: JSON.stringify(snap) } },
        { upsert: true },
      ).catch(() => {});
      memoryCache = { at: Date.now(), snap };
      return snap;
    }
  } catch {
    // Fall back to DB/default rates if offline or in tests.
  }

  const fallback: FxRatesSnapshot = {
    base: "USD",
    rates: { ...DEFAULT_FX_RATES },
    updatedAt: new Date().toISOString(),
    source: "fallback",
  };
  memoryCache = { at: Date.now(), snap: fallback };
  return fallback;
}

export async function getFxRates(forceRefresh = false): Promise<FxRatesSnapshot> {
  if (!forceRefresh && memoryCache && Date.now() - memoryCache.at < FX_TTL_MS) {
    return memoryCache.snap;
  }
  if (!forceRefresh) {
    try {
      const row = await PlatformConfig.findOne({ key: FX_CONFIG_KEY }).lean();
      if (row?.value) {
        const parsed = JSON.parse(row.value) as FxRatesSnapshot;
        const age = parsed.updatedAt ? Date.now() - new Date(parsed.updatedAt).getTime() : Infinity;
        if (parsed.rates && age < FX_TTL_MS) {
          const snap: FxRatesSnapshot = { ...parsed, source: "cache" };
          memoryCache = { at: Date.now(), snap };
          return snap;
        }
      }
    } catch {
      // ignore parse errors
    }
  }
  return refreshFxRates();
}
