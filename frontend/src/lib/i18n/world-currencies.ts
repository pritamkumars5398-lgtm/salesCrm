/**
 * World currency catalog (English names + applicable countries) for the Admin Subscription Plans editor.
 * Filters out non-country ISO technical/metal codes and ranks search matches cleanly.
 */

import { getCurrencySymbol } from "./currency";

export interface WorldCurrencyInfo {
  code: string;
  symbol: string;
  name: string;
  countries: string[];
}

const EXCLUDED_TECHNICAL_CODES = new Set([
  "XAU", "XAG", "XPT", "XPD", "XDR", "XTS", "XXX", "XBA", "XBB", "XBC", "XBD",
  "XSU", "XUA", "BOV", "CHE", "CHW", "CLF", "COU", "MXV", "USN", "UYI", "UYW",
  "VED", "SLE", "ZWG",
]);

export const CURRENCY_COUNTRY_CODES: Record<string, string[]> = {
  USD: ["US", "EC", "PA", "SV", "TL", "PR", "GU"],
  INR: ["IN"],
  NPR: ["NP"],
  PKR: ["PK"],
  BDT: ["BD"],
  LKR: ["LK"],
  BTN: ["BT"],
  MVR: ["MV"],
  AFN: ["AF"],
  CNY: ["CN"],
  HKD: ["HK"],
  MOP: ["MO"],
  TWD: ["TW"],
  JPY: ["JP"],
  KRW: ["KR"],
  KPW: ["KP"],
  SGD: ["SG"],
  MYR: ["MY"],
  THB: ["TH"],
  IDR: ["ID"],
  PHP: ["PH"],
  VND: ["VN"],
  KHR: ["KH"],
  LAK: ["LA"],
  MMK: ["MM"],
  BND: ["BN"],
  MNT: ["MN"],
  AED: ["AE"],
  SAR: ["SA"],
  QAR: ["QA"],
  KWD: ["KW"],
  BHD: ["BH"],
  OMR: ["OM"],
  ILS: ["IL"],
  JOD: ["JO"],
  LBP: ["LB"],
  IQD: ["IQ"],
  IRR: ["IR"],
  SYP: ["SY"],
  YER: ["YE"],
  TRY: ["TR"],
  RUB: ["RU"],
  UAH: ["UA"],
  BYN: ["BY"],
  KZT: ["KZ"],
  UZS: ["UZ"],
  KGS: ["KG"],
  TJS: ["TJ"],
  TMT: ["TM"],
  GEL: ["GE"],
  AMD: ["AM"],
  AZN: ["AZ"],
  MDL: ["MD"],
  EUR: ["DE", "FR", "IT", "ES", "NL", "BE", "AT", "PT", "IE", "FI", "GR", "SK", "SI", "EE", "LV", "LT", "LU", "MT", "CY", "HR"],
  GBP: ["GB"],
  CHF: ["CH", "LI"],
  SEK: ["SE"],
  NOK: ["NO"],
  DKK: ["DK", "GL"],
  PLN: ["PL"],
  CZK: ["CZ"],
  HUF: ["HU"],
  RON: ["RO"],
  BGN: ["BG"],
  RSD: ["RS"],
  ALL: ["AL"],
  BAM: ["BA"],
  MKD: ["MK"],
  ISK: ["IS"],
  CAD: ["CA"],
  MXN: ["MX"],
  BRL: ["BR"],
  ARS: ["AR"],
  CLP: ["CL"],
  COP: ["CO"],
  PEN: ["PE"],
  UYU: ["UY"],
  PYG: ["PY"],
  BOB: ["BO"],
  VES: ["VE"],
  CRC: ["CR"],
  DOP: ["DO"],
  GTQ: ["GT"],
  HNL: ["HN"],
  NIO: ["NI"],
  PAB: ["PA"],
  CUP: ["CU"],
  JMD: ["JM"],
  TTD: ["TT"],
  BBD: ["BB"],
  BSD: ["BS"],
  BZD: ["BZ"],
  GYD: ["GY"],
  SRD: ["SR"],
  HTG: ["HT"],
  XCD: ["AG", "DM", "GD", "KN", "LC", "VC"],
  AWG: ["AW"],
  ANG: ["CW", "SX"],
  KYD: ["KY"],
  BMD: ["BM"],
  AUD: ["AU"],
  NZD: ["NZ"],
  FJD: ["FJ"],
  PGK: ["PG"],
  SBD: ["SB"],
  VUV: ["VU"],
  WST: ["WS"],
  TOP: ["TO"],
  XPF: ["PF", "NC", "WF"],
  NGN: ["NG"],
  ZAR: ["ZA"],
  EGP: ["EG"],
  KES: ["KE"],
  GHS: ["GH"],
  MAD: ["MA"],
  TND: ["TN"],
  DZD: ["DZ"],
  LYD: ["LY"],
  ETB: ["ET"],
  TZS: ["TZ"],
  UGX: ["UG"],
  RWF: ["RW"],
  BIF: ["BI"],
  CDF: ["CD"],
  ZMW: ["ZM"],
  ZWL: ["ZW"],
  BWP: ["BW"],
  NAD: ["NA"],
  MZN: ["MZ"],
  AOA: ["AO"],
  MWK: ["MW"],
  MGA: ["MG"],
  MUR: ["MU"],
  SCR: ["SC"],
  SZL: ["SZ"],
  LSL: ["LS"],
  GMD: ["GM"],
  GNF: ["GN"],
  SLL: ["SL"],
  LRD: ["LR"],
  CVE: ["CV"],
  STN: ["ST"],
  DJF: ["DJ"],
  ERN: ["ER"],
  SOS: ["SO"],
  SDG: ["SD"],
  SSP: ["SS"],
  MRU: ["MR"],
  KMF: ["KM"],
  XOF: ["SN", "CI", "BJ", "BF", "ML", "NE", "TG", "GW"],
  XAF: ["CM", "GA", "CG", "TD", "CF", "GQ"],
};

const FALLBACK_CURRENCY_NAMES: Record<string, string> = {
  USD: "US Dollar",
  INR: "Indian Rupee",
  NPR: "Nepalese Rupee",
  CNY: "Chinese Yuan",
  RUB: "Russian Ruble",
  EUR: "Euro",
  GBP: "British Pound",
  AED: "UAE Dirham",
  SGD: "Singapore Dollar",
  AUD: "Australian Dollar",
  CAD: "Canadian Dollar",
  BRL: "Brazilian Real",
  NGN: "Nigerian Naira",
  JPY: "Japanese Yen",
  PKR: "Pakistani Rupee",
  BDT: "Bangladeshi Taka",
  LKR: "Sri Lankan Rupee",
  SAR: "Saudi Riyal",
  CHF: "Swiss Franc",
  KRW: "South Korean Won",
};

let cachedCatalog: WorldCurrencyInfo[] | null = null;

export function getWorldCurrencies(): WorldCurrencyInfo[] {
  if (cachedCatalog) return cachedCatalog;

  let codes: string[] = [];
  try {
    const intlAny = Intl as unknown as { supportedValuesOf?: (key: string) => string[] };
    if (typeof intlAny.supportedValuesOf === "function") {
      codes = intlAny.supportedValuesOf("currency");
    }
  } catch {
    // ignore
  }
  const mergedCodes = Array.from(
    new Set([
      ...Object.keys(CURRENCY_COUNTRY_CODES),
      ...Object.keys(FALLBACK_CURRENCY_NAMES),
      ...codes,
    ]),
  );

  let curNames: Intl.DisplayNames | null = null;
  let regionNames: Intl.DisplayNames | null = null;
  try {
    curNames = new Intl.DisplayNames(["en"], { type: "currency" });
    regionNames = new Intl.DisplayNames(["en"], { type: "region" });
  } catch {
    // ignore
  }

  cachedCatalog = mergedCodes
    .map((raw) => raw.toUpperCase())
    .filter((code) => /^[A-Z]{3}$/.test(code) && !EXCLUDED_TECHNICAL_CODES.has(code))
    .map((code) => {
      const name = curNames?.of(code) || FALLBACK_CURRENCY_NAMES[code] || code;
      const ccList = CURRENCY_COUNTRY_CODES[code] || [];
      const countries = ccList.map((cc) => regionNames?.of(cc) || cc);
      const symbol = getCurrencySymbol(code);
      return { code, symbol, name, countries };
    })
    .sort((a, b) => a.code.localeCompare(b.code));

  return cachedCatalog;
}

export function searchWorldCurrencies(
  list: WorldCurrencyInfo[],
  query: string,
): WorldCurrencyInfo[] {
  const q = query.trim().toLowerCase();
  if (!q) return list;

  const scored: { item: WorldCurrencyInfo; score: number }[] = [];
  for (const item of list) {
    const code = item.code.toLowerCase();
    const name = item.name.toLowerCase();
    const countries = item.countries.map((c) => c.toLowerCase());

    if (code === q) {
      scored.push({ item, score: 0 });
    } else if (countries.some((c) => c === q)) {
      scored.push({ item, score: 1 });
    } else if (code.startsWith(q)) {
      scored.push({ item, score: 2 });
    } else if (countries.some((c) => c.startsWith(q)) || name.startsWith(q)) {
      scored.push({ item, score: 3 });
    } else if (
      code.includes(q)
      || name.includes(q)
      || countries.some((c) => c.includes(q))
    ) {
      scored.push({ item, score: 4 });
    }
  }

  scored.sort((a, b) => a.score - b.score || a.item.code.localeCompare(b.item.code));
  return scored.map((s) => s.item);
}

const ZERO_DEC = new Set(["INR", "NPR", "PKR", "BDT", "LKR", "JPY", "KRW", "IDR", "VND", "NGN", "RUB", "KES", "HUF", "CLP", "COP"]);

export function calcFxDefault(usd: number, currency: string, rates?: Record<string, number>): number {
  const code = currency.toUpperCase();
  if (code === "USD") return usd;
  const rate = rates?.[code];
  if (!rate || rate <= 0) return usd;
  const raw = usd * rate;
  return ZERO_DEC.has(code) ? Math.round(raw) : Math.round(raw * 100) / 100;
}
