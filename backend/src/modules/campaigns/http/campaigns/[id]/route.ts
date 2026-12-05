// @ts-nocheck — ported from Next App Router; tighten when this module is rewritten.
import { NextResponse } from "@/shared/http/next-response";
import { Types } from "mongoose";
import { connectDB } from "@/infrastructure/db/connection";
import { Campaign } from "@/infrastructure/db/models/Campaign";
import { authorizeRecord } from "@/shared/auth/access-next";

/** GET /api/campaigns/[id] — campaign progress & per-lead errors. */
export async function GET(
  req: Request,
  props: { params: Promise<{ id: string }> }
) {
  const { id } = await props.params;
  await connectDB();
  const campaign = Types.ObjectId.isValid(id) ? await Campaign.findById(id).lean() : null;
  const access = await authorizeRecord(req, campaign, "Not found");
  if (!access.ok) return access.response;
  return NextResponse.json(campaign);
}
