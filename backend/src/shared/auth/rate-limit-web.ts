/**
 * Same limiter as shared/auth/rate-limit.ts, with a Web Request `clientIp`
 * for ported App Router handlers.
 */
export { clearRateLimit, hitRateLimit, enforceRateLimit } from "./rate-limit";

export function clientIp(req: Request): string {
  return (req.headers.get("x-forwarded-for") || "").split(",")[0].trim()
    || req.headers.get("x-real-ip")
    || "local";
}
