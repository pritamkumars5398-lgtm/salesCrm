/**
 * Currency formatting & regional preference helpers.
 * Kept under lib/i18n/ so future UI language selection sits alongside it cleanly.
 */

const STORAGE_KEY = "sa_currency";
export const CURRENCY_CHANGED_EVENT = "sa-currency-changed";

const ZERO_DECIMAL = new Set([
  "INR", "NPR", "PKR", "BDT", "LKR", "JPY", "KRW", "IDR", "VND", "NGN", "RUB", "KES", "HUF", "CLP", "COP",
]);

const LOCALE_FOR_CURRENCY: Record<string, string> = {
  INR: "en-IN",
  NPR: "ne-NP",
  PKR: "en-PK",
  BDT: "bn-BD",
  LKR: "si-LK",
  USD: "en-US",
  EUR: "de-DE",
  GBP: "en-GB",
  AED: "en-AE",
  SGD: "en-SG",
  AUD: "en-AU",
  CAD: "en-CA",
  BRL: "pt-BR",
  RUB: "ru-RU",
  NGN: "en-NG",
  JPY: "ja-JP",
  CNY: "zh-CN",
  HKD: "zh-HK",
  TWD: "zh-TW",
  KRW: "ko-KR",
  IDR: "id-ID",
  THB: "th-TH",
  VND: "vi-VN",
  MYR: "ms-MY",
  PHP: "en-PH",
  SAR: "ar-SA",
  CHF: "de-CH",
  PLN: "pl-PL",
  SEK: "sv-SE",
  NOK: "nb-NO",
  ZAR: "en-ZA",
};

const TZ_TO_CURRENCY: Record<string, string> = {
  "Asia/Kolkata": "INR",
  "Asia/Calcutta": "INR",
  "Asia/Kathmandu": "NPR",
  "Asia/Katmandu": "NPR",
  "Asia/Karachi": "PKR",
  "Asia/Dhaka": "BDT",
  "Asia/Colombo": "LKR",
  "Asia/Shanghai": "CNY",
  "Asia/Chongqing": "CNY",
  "Asia/Harbin": "CNY",
  "Asia/Urumqi": "CNY",
  "Asia/Hong_Kong": "HKD",
  "Asia/Taipei": "TWD",
  "Asia/Tokyo": "JPY",
  "Asia/Seoul": "KRW",
  "Asia/Singapore": "SGD",
  "Asia/Kuala_Lumpur": "MYR",
  "Asia/Bangkok": "THB",
  "Asia/Jakarta": "IDR",
  "Asia/Ho_Chi_Minh": "VND",
  "Asia/Saigon": "VND",
  "Asia/Manila": "PHP",
  "Asia/Dubai": "AED",
  "Asia/Riyadh": "SAR",
  "Europe/London": "GBP",
  "Europe/Zurich": "CHF",
  "Europe/Warsaw": "PLN",
  "Europe/Stockholm": "SEK",
  "Europe/Oslo": "NOK",
  "Europe/Copenhagen": "DKK",
  "Europe/Prague": "CZK",
  "Europe/Budapest": "HUF",
  "Europe/Bucharest": "RON",
  "Europe/Moscow": "RUB",
  "Asia/Yekaterinburg": "RUB",
  "Asia/Novosibirsk": "RUB",
  "Asia/Krasnoyarsk": "RUB",
  "Asia/Irkutsk": "RUB",
  "Asia/Vladivostok": "RUB",
  "Asia/Kamchatka": "RUB",
  "America/Sao_Paulo": "BRL",
  "America/Toronto": "CAD",
  "America/Vancouver": "CAD",
  "America/Mexico_City": "MXN",
  "Africa/Lagos": "NGN",
  "Africa/Johannesburg": "ZAR",
  "Africa/Nairobi": "KES",
  "Africa/Cairo": "EGP",
  "Pacific/Auckland": "NZD",
};

export function getSavedCurrency(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && /^[A-Z]{3}$/.test(saved)) return saved;
  } catch {
    // ignore
  }
  return null;
}

export function detectDefaultCurrency(): string {
  if (typeof window === "undefined") return "USD";
  try {
    const saved = getSavedCurrency();
    if (saved) return saved;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    if (TZ_TO_CURRENCY[tz]) return TZ_TO_CURRENCY[tz];
    if (tz.startsWith("Europe/")) return "EUR";
    if (tz.startsWith("Australia/")) return "AUD";
  } catch {
    // ignore
  }
  return "USD";
}

/**
 * Fetch /api/pricing/config respecting priority:
 * 1) Explicit/saved user currency (?currency=...)
 * 2) Backend Geo-IP (geoip-lite / CDN headers)
 * 3) Browser timezone fallback when backend GeoIP has no public IP (e.g. localhost)
 */
export async function fetchPricingConfigSmart(explicitCurrency?: string | null) {
  const chosen = (explicitCurrency || getSavedCurrency() || "").trim().toUpperCase();
  const url = chosen
    ? `/api/pricing/config?currency=${encodeURIComponent(chosen)}`
    : "/api/pricing/config";
  const res = await fetch(url);
  if (!res.ok) return null;
  const data = await res.json();
  if (!chosen && data?.geo?.detectedBy === "default") {
    const tzCurrency = detectDefaultCurrency();
    if (tzCurrency && tzCurrency !== "USD") {
      const retry = await fetch(`/api/pricing/config?currency=${encodeURIComponent(tzCurrency)}`);
      if (retry.ok) return retry.json();
    }
  }
  return data;
}

export function setPreferredCurrency(code: string) {
  const clean = code.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(clean) || typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, clean);
    window.dispatchEvent(new CustomEvent(CURRENCY_CHANGED_EVENT, { detail: clean }));
  } catch {
    // ignore
  }
}

export function clearPreferredCurrency() {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(STORAGE_KEY);
    window.dispatchEvent(new CustomEvent(CURRENCY_CHANGED_EVENT, { detail: "" }));
  } catch {
    // ignore
  }
}

const NATIVE_SYMBOL_LOCALE: Record<string, string> = {
  USD: "en-US",
  INR: "en-IN",
  NPR: "ne-NP",
  PKR: "en-PK",
  BDT: "bn-BD",
  LKR: "si-LK",
  CNY: "zh-CN",
  HKD: "zh-HK",
  TWD: "zh-TW",
  JPY: "ja-JP",
  KRW: "ko-KR",
  RUB: "ru-RU",
  EUR: "de-DE",
  GBP: "en-GB",
  AED: "en-AE",
  SAR: "ar-SA",
  SGD: "en-SG",
  AUD: "en-AU",
  CAD: "en-CA",
  BRL: "pt-BR",
  NGN: "en-NG",
  THB: "th-TH",
  VND: "vi-VN",
  IDR: "id-ID",
  MYR: "ms-MY",
  PHP: "en-PH",
  TRY: "tr-TR",
  CHF: "de-CH",
  PLN: "pl-PL",
  SEK: "sv-SE",
  NOK: "nb-NO",
  ZAR: "en-ZA",
};

/**
 * Resolve any ISO-4217 currency's original native symbol using Intl narrowSymbol
 * (e.g. USD -> $, INR -> ₹, NPR -> रू, CNY -> ¥, RUB -> ₽, EUR -> €).
 */
export function getCurrencySymbol(currency = "USD"): string {
  const code = currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) return "$";
  const locale = NATIVE_SYMBOL_LOCALE[code] || "en-US";
  try {
    const parts = new Intl.NumberFormat(locale, {
      style: "currency",
      currency: code,
      currencyDisplay: "narrowSymbol",
    }).formatToParts(0);
    const sym = parts.find((p) => p.type === "currency")?.value;
    if (sym) return sym;
  } catch {
    // ignore
  }
  return code;
}

export function formatMoney(amount: number, currency = "USD"): string {
  const code = currency.trim().toUpperCase();
  const isZeroDec = ZERO_DECIMAL.has(code) || Number.isInteger(amount);
  const numLocale = code === "INR" || code === "NPR" || code === "PKR" || code === "BDT" ? "en-IN" : "en-US";
  const symbol = getCurrencySymbol(code);
  try {
    const num = new Intl.NumberFormat(numLocale, {
      minimumFractionDigits: isZeroDec ? 0 : 2,
      maximumFractionDigits: isZeroDec ? 0 : 2,
    }).format(amount);
    return symbol === code ? `${code} ${num}` : `${symbol}${num}`;
  } catch {
    return `${symbol} ${amount.toLocaleString("en-US")}`;
  }
}
