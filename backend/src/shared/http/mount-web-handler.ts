/**
 * Mount a Next.js App Router-style handler on Express.
 * Handler signature: (req: Request, ctx?: { params: Promise<Record<string, string>> }) => Promise<Response | void>
 */
import type { RequestHandler, Response as ExpressResponse } from "express";
import { NextResponse } from "./next-response";
import { toWebRequest, type ExpressRequestWithRaw } from "./web-request";

type WebHandler = (
  req: Request,
  ctx: { params: Promise<Record<string, string>> },
) => Promise<Response | NextResponse | void> | Response | NextResponse | void;

async function pipeWebResponse(web: Response, res: ExpressResponse) {
  res.status(web.status);
  web.headers.forEach((value, key) => {
    if (key.toLowerCase() === "set-cookie") return; // handled below / via getSetCookie
    res.setHeader(key, value);
  });
  if (typeof (web as NextResponse).getSetCookie === "function") {
    for (const cookie of (web as NextResponse).getSetCookie()) {
      res.appendHeader("Set-Cookie", cookie);
    }
  }
  // getSetCookie on undici Response (Node 20+)
  const native = (web.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie?.() ?? [];
  for (const cookie of native) res.appendHeader("Set-Cookie", cookie);

  if (!web.body) {
    res.end();
    return;
  }
  const reader = web.body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        if (!res.write(Buffer.from(value))) {
          await new Promise<void>((resolve) => res.once("drain", resolve));
        }
      }
    }
    res.end();
  } catch (err) {
    try { res.destroy(err as Error); } catch { /* already closed */ }
  }
}

export function mountWebHandler(handler: WebHandler): RequestHandler {
  return async (req, res, next) => {
    try {
      const webReq = toWebRequest(req as ExpressRequestWithRaw);
      const params = { ...(req.params as Record<string, string>) };
      const result = await handler(webReq, { params: Promise.resolve(params) });
      if (res.headersSent) return;
      if (!result) {
        res.status(200).end();
        return;
      }
      await pipeWebResponse(result, res);
    } catch (err) {
      next(err);
    }
  };
}
