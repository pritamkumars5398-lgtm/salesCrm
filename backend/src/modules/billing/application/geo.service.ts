import geoip from "geoip-lite";

/**
 * Comprehensive ISO 3166-1 alpha-2 country -> ISO 4217 currency mapping.
 * Covers all major & regional markets; any unmapped territory defaults to USD.
 */
export const COUNTRY_TO_CURRENCY: Record<string, string> = {
  // South Asia
  IN: "INR", NP: "NPR", PK: "PKR", BD: "BDT", LK: "LKR", BT: "BTN", MV: "MVR", AF: "AFN",
  // East & Southeast Asia
  CN: "CNY", HK: "HKD", MO: "MOP", TW: "TWD", JP: "JPY", KR: "KRW",
  SG: "SGD", MY: "MYR", TH: "THB", ID: "IDR", PH: "PHP", VN: "VND",
  KH: "KHR", LA: "LAK", MM: "MMK", BN: "BND", MN: "MNT",
  // Middle East
  AE: "AED", SA: "SAR", QA: "QAR", KW: "KWD", BH: "BHD", OM: "OMR",
  IL: "ILS", JO: "JOD", LB: "LBP", IQ: "IQD", IR: "IRR", YE: "YER", TR: "TRY",
  // Eurasia / CIS (covers all 11 Russian timezones as RU -> RUB)
  RU: "RUB", UA: "UAH", BY: "BYN", KZ: "KZT", UZ: "UZS", GE: "GEL", AM: "AMD", AZ: "AZN", MD: "MDL",
  // Eurozone
  DE: "EUR", FR: "EUR", IT: "EUR", ES: "EUR", NL: "EUR", BE: "EUR", AT: "EUR",
  PT: "EUR", IE: "EUR", FI: "EUR", GR: "EUR", SK: "EUR", SI: "EUR", EE: "EUR",
  LV: "EUR", LT: "EUR", LU: "EUR", MT: "EUR", CY: "EUR", HR: "EUR",
  // Non-Euro Europe
  GB: "GBP", CH: "CHF", SE: "SEK", NO: "NOK", DK: "DKK", PL: "PLN",
  CZ: "CZK", HU: "HUF", RO: "RON", BG: "BGN", RS: "RSD", IS: "ISK",
  // North America
  US: "USD", CA: "CAD", MX: "MXN",
  // Central & South America
  BR: "BRL", AR: "ARS", CL: "CLP", CO: "COP", PE: "PEN", UY: "UYU",
  PY: "PYG", BO: "BOB", EC: "USD", VE: "VES", CR: "CRC", PA: "USD", DO: "DOP", GT: "GTQ",
  // Oceania
  AU: "AUD", NZ: "NZD", FJ: "FJD", PG: "PGK",
  // Africa
  NG: "NGN", ZA: "ZAR", EG: "EGP", KE: "KES", GH: "GHS", MA: "MAD",
  TN: "TND", DZ: "DZD", ET: "ETB", TZ: "TZS", UG: "UGX", RW: "RWF",
  SN: "XOF", CI: "XOF", CM: "XAF", MU: "MUR",
};

function isPrivateOrLoopbackIp(ip: string): boolean {
  if (!ip) return true;
  if (ip === "::1" || ip === "127.0.0.1" || ip === "localhost") return true;
  if (ip.startsWith("10.") || ip.startsWith("192.168.")) return true;
  if (ip.startsWith("172.")) {
    const second = Number(ip.split(".")[1]);
    if (second >= 16 && second <= 31) return true;
  }
  if (ip.startsWith("fc") || ip.startsWith("fd") || ip.startsWith("fe80:")) return true;
  return false;
}

export function extractClientIp(req: Request): string | null {
  const xff = req.headers.get("x-forwarded-for");
  const candidates = [
    ...(xff ? xff.split(",").map((s) => s.trim()) : []),
    req.headers.get("x-real-ip")?.trim() || "",
    req.headers.get("cf-connecting-ip")?.trim() || "",
  ];

  for (const raw of candidates) {
    if (!raw) continue;
    const ip = raw.startsWith("::ffff:") ? raw.slice(7) : raw;
    if (!isPrivateOrLoopbackIp(ip)) return ip;
  }
  return null;
}

/**
 * Detect 2-letter ISO country code from CDN headers (if any) or offline geoip-lite DB on VPS.
 * Returns null for localhost / private IPs.
 */
export function detectCountryFromRequest(req: Request): string | null {
  const headerCountry = (
    req.headers.get("x-vercel-ip-country")
    || req.headers.get("cf-ipcountry")
    || req.headers.get("cloudfront-viewer-country")
    || req.headers.get("x-country-code")
    || ""
  )
    .trim()
    .toUpperCase();

  if (/^[A-Z]{2}$/.test(headerCountry) && headerCountry !== "XX" && headerCountry !== "T1") {
    return headerCountry;
  }

  const ip = extractClientIp(req);
  if (!ip) return null;

  try {
    const hit = geoip.lookup(ip);
    if (hit?.country && /^[A-Z]{2}$/.test(hit.country)) {
      return hit.country;
    }
  } catch {
    // ignore geoip lookup errors
  }
  return null;
}

export function resolveRequestCurrency(
  req: Request,
  explicitCurrency?: string | null,
): { currency: string; country: string | null; detectedBy: "explicit" | "geoip" | "default" } {
  const cleanExplicit = (explicitCurrency || "").trim().toUpperCase();
  if (/^[A-Z]{3}$/.test(cleanExplicit)) {
    return {
      currency: cleanExplicit,
      country: detectCountryFromRequest(req),
      detectedBy: "explicit",
    };
  }

  const country = detectCountryFromRequest(req);
  if (country && COUNTRY_TO_CURRENCY[country]) {
    return {
      currency: COUNTRY_TO_CURRENCY[country],
      country,
      detectedBy: "geoip",
    };
  }

  return { currency: "USD", country, detectedBy: "default" };
}
