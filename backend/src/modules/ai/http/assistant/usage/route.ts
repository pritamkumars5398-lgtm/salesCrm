// @ts-nocheck — ported from Next App Router; tighten when this module is rewritten.
import { NextResponse } from "@/shared/http/next-response";
import { connectDB } from "@/infrastructure/db/connection";
import { authorizeWorkspace } from "@/shared/auth/access-next";
import { allowanceForClient, getAssistantAllowance } from "@/modules/ai/application/assistant-usage.service";

/** GET ?agentId — AI assistant tokens used / left this month (left: null = unlimited). */
export async function GET(req: Request) {
  await connectDB();
  const access = await authorizeWorkspace(req, new URL(req.url).searchParams.get("agentId"));
  if (!access.ok) return access.response;
  return NextResponse.json(allowanceForClient(await getAssistantAllowance(access.agentId)));
}
