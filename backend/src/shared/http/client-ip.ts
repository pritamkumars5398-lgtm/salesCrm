import type { Request } from "express";

/** The caller's IP. `trust proxy` is on, so Express already reads X-Forwarded-For. */
export function clientIp(req: Request): string {
  return req.ip || "local";
}
