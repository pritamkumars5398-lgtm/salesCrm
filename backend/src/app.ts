/**
 * Builds the Express app: global middleware, then one router per module.
 * Kept separate from main.ts so tests can mount it without opening a port.
 */
import express from "express";
import cookieParser from "cookie-parser";
import { env } from "@/config/env";
import { errorHandler, notFoundHandler } from "@/shared/http/error-handler";
import { createAuthModule } from "@/modules/auth/auth.module";
import { createLeadsModule } from "@/modules/leads/leads.module";
import { createPortedRouter } from "@/ported/register";
import type { ExpressRequestWithRaw } from "@/shared/http/web-request";

export function createApp(opts: { includePorted?: boolean } = {}) {
  const app = express();

  // Behind Next.js rewrites / a load balancer: trust X-Forwarded-* for req.ip and secure cookies.
  app.set("trust proxy", true);
  app.disable("x-powered-by");

  const captureRaw = (req: express.Request, _res: express.Response, buf: Buffer) => {
    (req as ExpressRequestWithRaw).rawBody = Buffer.from(buf);
  };

  app.use(express.json({ limit: "10mb", verify: captureRaw }));
  app.use(express.urlencoded({ extended: true, limit: "2mb", verify: captureRaw }));
  app.use(cookieParser());

  if (env.WEB_ORIGIN) {
    // Only needed when the browser calls this server directly instead of through Next.js.
    app.use((req, res, next) => {
      res.setHeader("Access-Control-Allow-Origin", env.WEB_ORIGIN!);
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Razorpay-Signature");
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
      res.setHeader("Vary", "Origin");
      if (req.method === "OPTIONS") return void res.sendStatus(204);
      next();
    });
  }

  app.get("/health", (_req, res) => {
    res.json({ ok: true });
  });

  // Clean-architecture modules (prefer these over ported duplicates).
  app.use("/api/auth", createAuthModule().router);
  app.use("/api/leads", createLeadsModule().router);

  // Feature-module route.ts handlers (and seed/upload leftovers).
  if (opts.includePorted !== false) {
    app.use("/api", createPortedRouter());
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
