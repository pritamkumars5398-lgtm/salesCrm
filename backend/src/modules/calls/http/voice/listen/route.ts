// @ts-nocheck - ported from Next App Router; tighten when this module is rewritten.
import { NextResponse } from "@/shared/http/next-response";
import { Types } from "mongoose";
import { connectDB } from "@/infrastructure/db/connection";
import { Call } from "@/infrastructure/db/models/Call";
import { signListenToken } from "@/shared/lib/listen-token";
import { isBridgeRunning } from "@/modules/calls/application/call.service";
import { authorizeRecord } from "@/shared/auth/access-next";

/** GET ?callId= → { token } for /ws/listen. Only for calls that are still live. */
export async function GET(req: Request) {
  const callId = new URL(req.url).searchParams.get("callId");
  if (!callId || !Types.ObjectId.isValid(callId)) {
    return NextResponse.json({ error: "callId required" }, { status: 400 });
  }
  if (!isBridgeRunning()) {
    return NextResponse.json({ error: "Live listening needs the app running via server.js (npm run dev:ngrok)." }, { status: 503 });
  }
  await connectDB();
  const found = await Call.findById(callId).select("active mode agentId").lean();
  const access = await authorizeRecord(req, found, "Call not found");
  if (!access.ok) return access.response;
  const call = access.record;
  if (!call.active || call.mode !== "ai") return NextResponse.json({ error: "This call is no longer live." }, { status: 409 });
  return NextResponse.json({ token: signListenToken(callId) });
}
