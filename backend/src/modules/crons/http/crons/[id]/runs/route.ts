// @ts-nocheck - ported from Next App Router; tighten when this module is rewritten.
import { NextResponse } from "@/shared/http/next-response";
import { Types } from "mongoose";
import { connectDB } from "@/infrastructure/db/connection";
import { CronJob } from "@/infrastructure/db/models/CronJob";
import { CronRun } from "@/infrastructure/db/models/CronRun";
import { Campaign } from "@/infrastructure/db/models/Campaign";
import { authorizeRecord } from "@/shared/auth/access-next";

function summarizeItems(items: Array<{ state?: string }> | undefined) {
  if (!items?.length) return null;
  let contacted = 0, failed = 0, skipped = 0, queued = 0, working = 0;
  for (const it of items) {
    if (it.state === "contacted") contacted++;
    else if (it.state === "failed") failed++;
    else if (it.state === "skipped") skipped++;
    else if (it.state === "working") working++;
    else queued++;
  }
  return {
    total: items.length,
    sent: contacted,
    failed,
    skipped,
    queued: queued + working,
    working,
  };
}

/** GET - this schedule's recent runs, with progress of outreach / call results. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await connectDB();
  const { id } = await params;
  const job = Types.ObjectId.isValid(id) ? await CronJob.findById(id).select("agentId").lean() : null;
  const access = await authorizeRecord(req, job, "Not found");
  if (!access.ok) return access.response;

  const runs = await CronRun.find({ jobId: id }).sort({ startedAt: -1 }).limit(30).lean();
  const campaigns = await Campaign.find({ _id: { $in: runs.map((r) => r.campaignId).filter(Boolean) } })
    .select("status total sent failed skipped").lean();
  const byId = new Map(campaigns.map((c) => [String(c._id), c]));
  return NextResponse.json(runs.map((r) => {
    const c = r.campaignId ? byId.get(String(r.campaignId)) : null;
    const itemSummary = !c ? summarizeItems(r.items) : null;
    return {
      _id: String(r._id),
      trigger: r.trigger,
      status: r.status,
      detail: r.detail,
      startedAt: r.startedAt,
      finishedAt: r.finishedAt,
      itemCount: Array.isArray(r.items) ? r.items.length : 0,
      campaign: c
        ? { _id: String(c._id), status: c.status, total: c.total, sent: c.sent, failed: c.failed, skipped: c.skipped }
        : itemSummary
          ? {
              _id: null,
              status: r.status === "running" ? "running" : "completed",
              total: itemSummary.total,
              sent: itemSummary.sent,
              failed: itemSummary.failed,
              skipped: itemSummary.skipped,
            }
          : null,
    };
  }));
}
