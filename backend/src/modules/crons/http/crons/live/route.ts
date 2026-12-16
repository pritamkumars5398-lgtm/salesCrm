// @ts-nocheck - ported from Next App Router; tighten when this module is rewritten.
/**
 * GET /api/crons/live?agentId=…
 * Schedule runs to show in the floating "running now" panel: what each is doing
 * right now, per-lead progress, and runs that finished in the last 2 minutes.
 */
import { NextResponse } from "@/shared/http/next-response";
import { connectDB } from "@/infrastructure/db/connection";
import { authorizeWorkspace } from "@/shared/auth/access-next";
import { listLiveRuns } from "@/modules/crons/application/cron-runs.service";

export async function GET(req: Request) {
  await connectDB();
  const { searchParams } = new URL(req.url);
  const access = await authorizeWorkspace(req, searchParams.get("agentId"));
  if (!access.ok) return access.response;
  return NextResponse.json(await listLiveRuns(String(access.agentId)));
}
