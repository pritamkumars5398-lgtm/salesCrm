/**
 * Signed session cookie: base64url(JSON payload) + "." + base64url(HMAC-SHA256(payload)).
 *
 * Byte-for-byte the same format as the web app's src/lib/session.ts (which uses
 * Web Crypto for the Edge middleware), so a cookie signed here is accepted there
 * and the other way round, as long as both use the same AUTH_SECRET.
 */
import crypto from "crypto";
import { env } from "@/config/env";

export const SESSION_COOKIE = "sa_session";
export const SESSION_MAX_AGE_SEC = 30 * 24 * 60 * 60;

export interface SessionPayload {
  uid: string;
  email: string;
  /** must match User.sessionVersion — bumping it signs the user out everywhere */
  sv: number;
  exp: number;
}

function sign(body: string): Buffer {
  return crypto.createHmac("sha256", env.AUTH_SECRET).update(body).digest();
}

export async function signSession(input: Omit<SessionPayload, "exp">): Promise<string> {
  const payload: SessionPayload = { ...input, exp: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SEC };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(body).toString("base64url")}`;
}

export async function verifySession(token: string | undefined | null): Promise<SessionPayload | null> {
  if (!token) return null;
  const dot = token.indexOf(".");
  if (dot <= 0 || dot !== token.lastIndexOf(".")) return null;
  const body = token.slice(0, dot);
  try {
    const given = Buffer.from(token.slice(dot + 1), "base64url");
    const expected = sign(body);
    if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as SessionPayload;
    if (!payload.uid || typeof payload.exp !== "number" || payload.exp * 1000 < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

/** Read a cookie value from a raw Cookie header. */
export function readCookie(header: string | null, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) return decodeURIComponent(part.slice(eq + 1).trim());
  }
  return undefined;
}

/** Express `res.cookie` options (maxAge in milliseconds). */
export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_MAX_AGE_SEC * 1000,
  };
}

/** Options for the NextResponse.cookies.set shim (maxAge in seconds). */
export function nextSessionCookieOptions() {
  return {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_MAX_AGE_SEC,
  };
}
