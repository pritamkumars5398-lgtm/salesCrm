// @ts-nocheck - ported from Next App Router; tighten when this module is rewritten.
/**
 * GET /api/crons/call-check?agentId=…
 * "Check now": the same pre-flight every automated call batch runs before dialling
 * (voice set-up, caller number, bridge, credits, calling hours, Plivo, ElevenLabs/Gemini, free line).
 */
import { NextResponse } from "@/shared/http/next-response";
import { connectDB } from "@/infrastructure/db/connection";
import { authorizeWorkspace } from "@/shared/auth/access-next";
import { callPreflight } from "@/modules/calls/application/call-preflight";

export async function GET(req: Request) {
  await connectDB();
  const { searchParams } = new URL(req.url);
  const access = await authorizeWorkspace(req, searchParams.get("agentId"));
  if (!access.ok) return access.response;
  const result = await callPreflight(String(access.agentId), { ignoreAgentStatus: false });
  return NextResponse.json(result);
}
