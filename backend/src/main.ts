/**
 * Process entry: config → database → HTTP + WebSocket server → scheduler.
 */
import http from "http";
import { parse } from "url";
import WebSocket from "ws";
import { env } from "@/config/env";
import { connectDB, disconnectDB } from "@/infrastructure/db/connection";
import { logger } from "@/shared/logger/logger";
import { createApp } from "./app";
// Ensure the in-process event bus is installed on globalThis for the telephony bridge.
import "@/shared/events/event-bus";

// Plain JS bridges (same as the old server.js).
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { handlePlivoStream } = require("./realtime/telephony-bridge") as {
  handlePlivoStream: (ws: WebSocket, req: http.IncomingMessage) => Promise<void>;
};
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { handleListener } = require("./realtime/live-listen") as {
  handleListener: (ws: WebSocket, req: http.IncomingMessage) => Promise<void>;
};

process.env.TELEPHONY_BRIDGE_ACTIVE = "1";
process.env.WS_NO_BUFFER_UTIL = "true";

async function main() {
  await connectDB();
  // Warm Razorpay / fake-payment settings (admin panel DB overrides .env).
  try {
    const { ensurePaymentSettings } = await import("@/modules/billing/application/payment-config.service");
    const pay = await ensurePaymentSettings();
    logger.info(`Payments: mode=${pay.mode} source=${pay.source} keys=${pay.keyId ? "set" : "missing"}`);
  } catch (err) {
    logger.warn("Payment config warm-up skipped", err);
  }

  const app = createApp();
  const server = http.createServer(app);

  const plivoWss = new WebSocket.Server({ noServer: true });
  plivoWss.on("connection", (ws, req) => {
    handlePlivoStream(ws, req).catch((err) => {
      logger.error("[TelephonyBridge] Unhandled stream error", err);
      try { ws.close(); } catch { /* ignore */ }
    });
  });

  const listenWss = new WebSocket.Server({ noServer: true });
  listenWss.on("connection", (ws, req) => {
    handleListener(ws, req).catch(() => { try { ws.close(); } catch { /* ignore */ } });
  });

  const OWN_WS: Record<string, WebSocket.Server> = {
    "/ws/plivo": plivoWss,
    "/ws/listen": listenWss,
  };

  server.on("upgrade", (req, socket, head) => {
    const { pathname } = parse(req.url || "");
    const wss = pathname ? OWN_WS[pathname] : undefined;
    if (!wss) {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, req);
    });
  });

  server.listen(env.PORT, env.HOST, () => {
    logger.info(`API listening on http://${env.HOST}:${env.PORT}`);
    logger.info(`Plivo bridge ws://${env.HOST}:${env.PORT}/ws/plivo`);
    logger.info(`Live listen ws://${env.HOST}:${env.PORT}/ws/listen`);
    startScheduler();
  });

  const shutdown = (signal: string) => {
    logger.info(`${signal} received, shutting down`);
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

/**
 * Schedules only run when something calls /api/crons/execute. This server is
 * long-running, so it does that itself once a minute (the route claims each
 * due job atomically, so an external cron calling it too can't double-run).
 * Set DISABLE_INTERNAL_SCHEDULER=true when a hosted cron already calls it.
 */
function startScheduler() {
  if (process.env.DISABLE_INTERNAL_SCHEDULER === "true") return;
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const res = await fetch(`http://127.0.0.1:${env.PORT}/api/crons/execute`, {
        method: "POST",
        headers: process.env.CRON_SECRET ? { Authorization: `Bearer ${process.env.CRON_SECRET}` } : {},
        signal: AbortSignal.timeout(10 * 60 * 1000),
      });
      const body = await res.json().catch(() => ({})) as { ran?: number; resumedCampaigns?: unknown[]; results?: unknown };
      if (!res.ok) logger.error(`[Scheduler] /api/crons/execute answered ${res.status}`);
      else if ((body.ran ?? 0) > 0 || (body.resumedCampaigns?.length ?? 0) > 0) {
        logger.info("[Scheduler] tick", { results: body.results, resumed: body.resumedCampaigns });
      }
    } catch (err) {
      logger.error("[Scheduler] tick failed", err);
    } finally {
      running = false;
    }
  };
  setTimeout(tick, 15_000);
  setInterval(tick, 60_000);
  logger.info("Scheduler running - due schedules checked every minute");
}

main().catch((err) => {
  logger.error("Failed to start", err);
  process.exit(1);
});
