// @ts-nocheck - ported from Next App Router; tighten when this module is rewritten.
import { NextResponse } from "@/shared/http/next-response";
import { connectDB } from "@/infrastructure/db/connection";
import { authorizeWorkspace } from "@/shared/auth/access-next";
import { getChannelStatus } from "@/modules/settings/application/channel-status.service";

/** GET ?agentId[&fresh=1] - customer-safe status of every channel (no providers, models or keys). */
export async function GET(req: Request) {
  await connectDB();
  const { searchParams } = new URL(req.url);
  const access = await authorizeWorkspace(req, searchParams.get("agentId"));
  if (!access.ok) return access.response;
  const channels = await getChannelStatus(access.agentId, { fresh: searchParams.get("fresh") === "1" });
  return NextResponse.json({ checkedAt: new Date().toISOString(), channels });
}
