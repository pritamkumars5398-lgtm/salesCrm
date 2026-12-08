/**
 * Turn an Express request into a Web Fetch Request so ported App Router
 * handlers can keep using `req.json()`, `req.formData()`, `req.text()`, etc.
 */
import type { Request as ExpressRequest } from "express";
import { Readable } from "stream";

export type ExpressRequestWithRaw = ExpressRequest & { rawBody?: Buffer };

export function toWebRequest(req: ExpressRequestWithRaw): Request {
  const host = req.get("host") || "localhost";
  const proto = (req.get("x-forwarded-proto") || req.protocol || "http").split(",")[0].trim();
  const url = `${proto}://${host}${req.originalUrl}`;

  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    if (key === "host" || key === "connection" || key === "content-length") continue;
    headers.set(key, Array.isArray(value) ? value.join(", ") : value);
  }

  const method = req.method.toUpperCase();
  const init: RequestInit & { duplex?: "half" } = { method, headers };

  if (method !== "GET" && method !== "HEAD") {
    const contentType = (req.headers["content-type"] || "").toLowerCase();
    if (contentType.includes("multipart/form-data")) {
      // Body stream is still unread (express.json ignores multipart).
      init.body = Readable.toWeb(req) as unknown as BodyInit;
      init.duplex = "half";
    } else if (req.rawBody && req.rawBody.length) {
      init.body = new Uint8Array(req.rawBody);
    } else if (typeof req.body === "string") {
      init.body = req.body;
    } else if (Buffer.isBuffer(req.body)) {
      init.body = new Uint8Array(req.body);
    } else if (req.body && typeof req.body === "object") {
      // express.json / urlencoded already parsed it - re-serialize.
      if (contentType.includes("application/x-www-form-urlencoded")) {
        const params = new URLSearchParams();
        for (const [k, v] of Object.entries(req.body as Record<string, unknown>)) params.set(k, String(v ?? ""));
        init.body = params.toString();
        if (!headers.has("content-type")) headers.set("content-type", "application/x-www-form-urlencoded");
      } else {
        init.body = JSON.stringify(req.body);
        if (!headers.has("content-type")) headers.set("content-type", "application/json");
      }
    }
  }

  return new Request(url, init);
}
