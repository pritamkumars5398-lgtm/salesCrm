// @ts-nocheck — ported from Next App Router; tighten when this module is rewritten.
import { NextResponse } from "@/shared/http/next-response";
import { connectDB } from "@/infrastructure/db/connection";
import { sendCallWhatsAppDetails, verifyCallToken } from "@/modules/calls/application/call.service";

/** Internal: the telephony bridge relays the voice agent's send_whatsapp_details tool call. */
export async function POST(req: Request) {
  const { callId, token, topic } = await req.json().catch(() => ({}));
  await connectDB();
  const call = await verifyCallToken(callId ?? null, token ?? null);
  if (!call) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const result = await sendCallWhatsAppDetails(String(call._id), String(topic || ""), "during_call");
  return NextResponse.json(result);
}
