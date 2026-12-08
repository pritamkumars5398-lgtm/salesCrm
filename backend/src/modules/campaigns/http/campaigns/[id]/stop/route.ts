// @ts-nocheck - ported from Next App Router; tighten when this module is rewritten.
import { NextResponse } from "@/shared/http/next-response";
import { Types } from "mongoose";
import { connectDB } from "@/infrastructure/db/connection";
import { Campaign } from "@/infrastructure/db/models/Campaign";
import { stopCampaign } from "@/modules/campaigns/application/campaign.service";
import { authorizeRecord } from "@/shared/auth/access-next";

/** POST /api/campaigns/[id]/stop - cancel/stop an in-flight outreach campaign. */
export async function POST(
  req: Request,
  props: { params: Promise<{ id: string }> }
) {
  const { id } = await props.params;
  await connectDB();
  const existing = Types.ObjectId.isValid(id) ? await Campaign.findById(id).select("agentId").lean() : null;
  const access = await authorizeRecord(req, existing, "Not found");
  if (!access.ok) return access.response;

  const campaign = await stopCampaign(id);
  if (!campaign) return NextResponse.json({ error: "Not found" }, { status: 404 });

  return NextResponse.json(campaign);
}
