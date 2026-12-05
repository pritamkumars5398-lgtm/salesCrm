// @ts-nocheck — ported from Next App Router; tighten when this module is rewritten.
import { NextResponse } from "@/shared/http/next-response";
import { Types } from "mongoose";
import { connectDB } from "@/infrastructure/db/connection";
import { Campaign } from "@/infrastructure/db/models/Campaign";
import { retryFailedLeads, processCampaign } from "@/modules/campaigns/application/campaign.service";
import { getAppBaseUrl } from "@/modules/settings/application/settings.service";
import { authorizeRecord } from "@/shared/auth/access-next";

/** POST /api/campaigns/[id]/retry — requeue the campaign's failed leads. */
export async function POST(
  req: Request,
  props: { params: Promise<{ id: string }> }
) {
  const { id } = await props.params;
  await connectDB();
  const existing = Types.ObjectId.isValid(id) ? await Campaign.findById(id).select("agentId").lean() : null;
  const access = await authorizeRecord(req, existing, "Not found");
  if (!access.ok) return access.response;

  const campaign = await retryFailedLeads(id);
  if (!campaign) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const baseUrl = getAppBaseUrl(req);
  // Retry is an explicit user action — allowed even while the agent is in Draft.
  void processCampaign(id, { baseUrl, ignoreAgentStatus: true }).catch((err) => {
    console.error(`[retry] campaign ${id} processing error:`, err);
  });

  return NextResponse.json(campaign);
}
