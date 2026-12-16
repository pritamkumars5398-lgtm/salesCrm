// @ts-nocheck - ported from Next App Router; tighten when this module is rewritten.
/**
 * POST /api/crons/execute
 * Called by an external scheduler (Vercel Cron, GitHub Actions, cURL) every minute.
 * - Executes all enabled cron jobs whose nextRunAt is due.
 * - Resumes any unfinished outreach campaigns (one slice each, so a single
 *   invocation stays short; large campaigns finish across multiple ticks).
 *
 * Auth: when CRON_SECRET is set, requires `Authorization: Bearer <secret>`
 * or `x-cron-secret: <secret>`.
 */
import { NextResponse } from "@/shared/http/next-response";
import { connectDB } from "@/infrastructure/db/connection";
import { CronJob } from "@/infrastructure/db/models/CronJob";
import { computeNextRun } from "@/shared/lib/utils/cron";
import { runCronJob, resumeUnfinishedCampaigns } from "@/modules/crons/application/cron.service";
import { getAppBaseUrl } from "@/modules/settings/application/settings.service";

declare global {
  var __schedulerLastTick: number | undefined;
}

function isAuthorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return true; // not configured (dev) - allow
  const auth = req.headers.get("authorization") || "";
  const headerSecret = req.headers.get("x-cron-secret") || "";
  return auth === `Bearer ${secret}` || headerSecret === secret;
}

export async function POST(req: Request) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await connectDB();
  // Heartbeat: lets the Schedules page tell "about to run" from "nobody is triggering schedules".
  globalThis.__schedulerLastTick = Date.now();

  const now = new Date();
  const baseUrl = getAppBaseUrl(req);

  const dueCrons = await CronJob.find({
    enabled: true,
    nextRunAt: { $lte: now },
  }).lean();

  const results: { id: string; name: string; action: string; ok: boolean; detail?: string }[] = [];

  for (const job of dueCrons) {
    let nextRunAt: Date;
    try {
      nextRunAt = computeNextRun(job.cronExpression, now);
    } catch (err) {
      results.push({
        id: String(job._id),
        name: job.name,
        action: job.action,
        ok: false,
        detail: `Invalid schedule expression: ${err instanceof Error ? err.message : String(err)}`,
      });
      // Park far ahead so a bad expression doesn't hammer every tick.
      await CronJob.updateOne({ _id: job._id }, { nextRunAt: new Date(now.getTime() + 24 * 60 * 60 * 1000) });
      continue;
    }

    // Claim the schedule slot BEFORE executing so an overlapping scheduler tick
    // (or a slow run) can't execute the same job twice.
    const claimed = await CronJob.findOneAndUpdate(
      { _id: job._id, nextRunAt: job.nextRunAt },
      {
        lastRunAt: now,
        nextRunAt,
        $inc: { runCount: 1 },
      }
    );
    if (!claimed) continue; // another invocation took it

    let ok = false;
    let detail: string | undefined;
    try {
      ({ ok, detail } = await runCronJob(job, baseUrl, "schedule"));
    } catch (err) {
      detail = err instanceof Error ? err.message : String(err);
    }

    results.push({ id: String(job._id), name: job.name, action: job.action, ok, detail });
  }

  let resumed: string[] = [];
  try {
    resumed = await resumeUnfinishedCampaigns(baseUrl);
  } catch (err) {
    resumed = [`resume error: ${err instanceof Error ? err.message : String(err)}`];
  }

  return NextResponse.json({ ran: results.length, results, resumedCampaigns: resumed });
}
