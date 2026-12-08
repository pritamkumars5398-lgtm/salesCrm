// @ts-nocheck - ported from Next App Router; tighten when this module is rewritten.
import { NextResponse } from "@/shared/http/next-response";
import { Types } from "mongoose";
import { connectDB } from "@/infrastructure/db/connection";
import { CronJob } from "@/infrastructure/db/models/CronJob";
import { CronRun } from "@/infrastructure/db/models/CronRun";
import { Campaign } from "@/infrastructure/db/models/Campaign";
import { authorizeRecord } from "@/shared/auth/access-next";

/** GET - this schedule's recent runs, with the progress of any outreach they started. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await connectDB();
  const { id } = await params;
  const job = Types.ObjectId.isValid(id) ? await CronJob.findById(id).select("agentId").lean() : null;
  const access = await authorizeRecord(req, job, "Not found");
  if (!access.ok) return access.response;

  const runs = await CronRun.find({ jobId: id }).sort({ startedAt: -1 }).limit(15).lean();
  const campaigns = await Campaign.find({ _id: { $in: runs.map((r) => r.campaignId).filter(Boolean) } })
    .select("status total sent failed skipped").lean();
  const byId = new Map(campaigns.map((c) => [String(c._id), c]));
  return NextResponse.json(runs.map((r) => {
    const c = r.campaignId ? byId.get(String(r.campaignId)) : null;
    return {
      _id: String(r._id), trigger: r.trigger, status: r.status, detail: r.detail,
      startedAt: r.startedAt, finishedAt: r.finishedAt,
      campaign: c ? { _id: String(c._id), status: c.status, total: c.total, sent: c.sent, failed: c.failed, skipped: c.skipped } : null,
    };
  }));
}
