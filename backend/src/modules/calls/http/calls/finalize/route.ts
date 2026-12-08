// @ts-nocheck - ported from Next App Router; tighten when this module is rewritten.
import { NextResponse } from "@/shared/http/next-response";
import { connectDB } from "@/infrastructure/db/connection";
import { onBridgeEnded, verifyCallToken } from "@/modules/calls/application/call.service";

/** Internal: the telephony bridge reports that the media stream has closed. */
export async function POST(req: Request) {
  const { callId, token } = await req.json().catch(() => ({}));
  await connectDB();
  const call = await verifyCallToken(callId ?? null, token ?? null);
  if (!call) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  await onBridgeEnded(call);
  return NextResponse.json({ ok: true });
}
