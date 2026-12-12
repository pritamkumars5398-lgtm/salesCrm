import { connectDB } from "@/infrastructure/db/connection";
import { buildPlivoHangupXml } from "@/infrastructure/providers/plivo.provider";
import { getPublicAppUrl } from "@/modules/calls/application/call.service";
import { answerInboundCall, endInboundCall, InboundParams } from "@/modules/calls/application/inbound.service";

/**
 * Plivo Application for a workspace's number: answer URL (incoming call rings)
 * and hang-up URL (`&event=hangup`). The URL carries agentId + a signed key.
 */
async function params(req: Request): Promise<InboundParams> {
  const url = new URL(req.url);
  const p: Record<string, string> = Object.fromEntries(url.searchParams);
  if (req.method === "POST") {
    try {
      (await req.formData()).forEach((v, k) => { if (typeof v === "string" && !(k in p)) p[k] = v; });
    } catch { /* body optional */ }
  }
  return p as InboundParams;
}

function xml(body: string) {
  return new Response(body, { status: 200, headers: { "Content-Type": "application/xml; charset=utf-8" } });
}

async function handle(req: Request) {
  const p = await params(req);
  try {
    await connectDB();
    if (p.event === "hangup") {
      await endInboundCall(p);
      return new Response("ok", { status: 200 });
    }
    return xml(await answerInboundCall(p, getPublicAppUrl(req)));
  } catch (err) {
    console.error("[Inbound call] failed:", err instanceof Error ? err.message : err);
    return p.event === "hangup" ? new Response("ok", { status: 200 }) : xml(buildPlivoHangupXml());
  }
}

export async function GET(req: Request) { return handle(req); }
export async function POST(req: Request) { return handle(req); }
