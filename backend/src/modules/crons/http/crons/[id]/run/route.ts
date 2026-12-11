// @ts-nocheck - ported from Next App Router; tighten when this module is rewritten.
/**
 * POST /api/crons/[id]/run
 * Manually trigger a cron job immediately (Run Now).
 */
import { NextResponse } from "@/shared/http/next-response";
import { connectDB } from "@/infrastructure/db/connection";
import { CronJob } from "@/infrastructure/db/models/CronJob";
import { computeNextRun } from "@/shared/lib/utils/cron";
import { runCronJob } from "@/modules/crons/application/cron.service";
import { getAppBaseUrl } from "@/modules/settings/application/settings.service";
import { authorizeRecord } from "@/shared/auth/access-next";
import { Types } from "mongoose";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  await connectDB();
  const { id } = await params;

  const found = Types.ObjectId.isValid(id) ? await CronJob.findById(id).lean() : null;
  const access = await authorizeRecord(req, found, "Not found", { minRole: "admin" });
  if (!access.ok) return access.response;
  const job = access.record;

  let ok = false;
  let detail: string | undefined;
  const now = new Date();

  try {
    ({ ok, detail } = await runCronJob(job, getAppBaseUrl(req), "manual"));
  } catch (err) {
    detail = err instanceof Error ? err.message : String(err);
  }

  let nextRunAt: Date | undefined;
  try {
    nextRunAt = computeNextRun(job.cronExpression);
  } catch {
    nextRunAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  }
  const updated = await CronJob.findByIdAndUpdate(
    id,
    { lastRunAt: now, nextRunAt, $inc: { runCount: 1 } },
    { new: true }
  ).lean();

  return NextResponse.json({ ok, detail, job: updated });
}
