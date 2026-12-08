// @ts-nocheck - ported from Next App Router; tighten when this module is rewritten.
import { eventEmitter } from "@/shared/events/event-bus";
import { authorizeLead } from "@/shared/auth/access-next";
import { syncLeadEmails } from "@/modules/messaging/application/email-sync.service";

export const dynamic = "force-dynamic";

const SYNC_INTERVAL_MS = 5000;
const HEARTBEAT_MS = 15000;

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const leadId = searchParams.get("leadId");

  const access = await authorizeLead(req, leadId);
  if (!access.ok) return access.response;

  let syncIntervalId: NodeJS.Timeout | undefined;
  let heartbeatIntervalId: NodeJS.Timeout | undefined;
  let syncInFlight = false;
  let closed = false;
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      const push = (payload: Record<string, unknown>) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        } catch {
          closed = true;
        }
      };

      const onMessage = (data: { leadId?: string }) => {
        if (String(data.leadId) === String(leadId)) {
          push({ type: "message", leadId });
        }
      };

      const onTyping = (data: {
        leadId?: string;
        role?: string;
        isTyping?: boolean;
        by?: string;
      }) => {
        if (String(data.leadId) === String(leadId)) {
          push({
            type: "typing",
            leadId,
            role: data.role,
            isTyping: data.isTyping,
            by: data.by,
          });
        }
      };

      eventEmitter.on("message", onMessage);
      eventEmitter.on("typing", onTyping);
      push({ type: "connected" });

      // Call IMAP sync in-process - no self-HTTP fetch (that can hang under
      // an open SSE connection on the custom Node server).
      const runSync = async () => {
        if (closed || syncInFlight || !leadId) return;
        syncInFlight = true;
        try {
          const result = await syncLeadEmails(leadId);
          if (result.count > 0) {
            push({ type: "message", leadId });
          }
        } catch (err) {
          console.error("SSE background sync error:", err);
        } finally {
          syncInFlight = false;
        }
      };

      void runSync();
      syncIntervalId = setInterval(() => {
        void runSync();
      }, SYNC_INTERVAL_MS);

      heartbeatIntervalId = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`: ping\n\n`));
        } catch {
          closed = true;
        }
      }, HEARTBEAT_MS);

      const cleanup = () => {
        if (closed) return;
        closed = true;
        eventEmitter.off("message", onMessage);
        eventEmitter.off("typing", onTyping);
        if (syncIntervalId) clearInterval(syncIntervalId);
        if (heartbeatIntervalId) clearInterval(heartbeatIntervalId);
        try {
          controller.close();
        } catch {
          // already closed
        }
      };

      req.signal.addEventListener("abort", cleanup);
    },
    cancel() {
      closed = true;
      if (syncIntervalId) clearInterval(syncIntervalId);
      if (heartbeatIntervalId) clearInterval(heartbeatIntervalId);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
