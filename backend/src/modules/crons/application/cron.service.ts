import { Agent } from "@/infrastructure/db/models/Agent";
import { Call } from "@/infrastructure/db/models/Call";
import { CronJob } from "@/infrastructure/db/models/CronJob";
import { CronRun } from "@/infrastructure/db/models/CronRun";
import { Lead, type ILead } from "@/infrastructure/db/models/Lead";
import { computeNextRun } from "@/shared/lib/utils/cron";
import {
  createCampaign,
  processCampaignSlice,
  findResumableCampaigns,
  preflightCheck,
  BATCH_SLICE,
} from "@/modules/campaigns/application/campaign.service";
import { runFullSync } from "@/modules/scrapers/application/apify.service";
import {
  callSlots,
  getVoiceSetupError,
  placeAiCall,
  waitForCallSlot,
} from "@/modules/calls/application/call.service";

export interface CronRunResult {
  ok: boolean;
  detail: string;
  /** outreach campaign started by this run, so the UI can show its leads */
  campaignId?: string;
}

/** Minimal shape needed to execute a job (works for hydrated and lean docs). */
export interface CronJobLike {
  agentId: unknown;
  action: string;
  batchSize?: number;
}

function resolveBatchSize(job: CronJobLike): number {
  const n = typeof job.batchSize === "number" ? job.batchSize : 10;
  if (!Number.isFinite(n)) return 10;
  return Math.min(100, Math.max(1, Math.round(n)));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Execute one cron job's action. Called both by the scheduler endpoint and the
 * manual "Run now" button. Outreach goes through the campaign pipeline so runs
 * are resumable and can never double-send.
 */
export async function executeCronJob(job: CronJobLike, baseUrl: string): Promise<CronRunResult> {
  const agentId = String(job.agentId);
  const agent = await Agent.findById(agentId).lean();
  const batchSize = resolveBatchSize(job);

  if (!agent || agent.deletedAt) {
    return { ok: false, detail: "Workspace no longer exists. Skipping." };
  }
  if (agent.status === "inactive" && job.action !== "resume_agent") {
    return { ok: true, detail: "Agent is inactive (unpublished). Skipping cron execution." };
  }

  if (job.action === "start_outreach") {
    const campaign = await createCampaign(agentId, "cron", { limit: batchSize });
    if (!campaign) return { ok: true, detail: "No eligible leads to contact - every lead with contact info was already contacted, or AI is off for them." };

    const { remaining, campaign: fresh } = await processCampaignSlice(String(campaign._id), {
      baseUrl,
      maxLeads: Math.min(BATCH_SLICE, batchSize),
    });
    const sent = fresh?.sent ?? 0;
    const failed = fresh?.failed ?? 0;
    return {
      ok: true,
      campaignId: String(campaign._id),
      detail: `${campaign.total} lead${campaign.total === 1 ? "" : "s"} picked (batch ${batchSize}): ${sent} contacted, ${failed} failed${remaining > 0 ? `, ${remaining} still queued (continues automatically)` : ""}.`,
    };
  }

  if (job.action === "sync_apify") {
    // Scheduled "scrape → outreach": run all enabled scrapers, import the
    // results, then hand the fresh leads to the campaign pipeline.
    const { imported, notes } = await runFullSync(agentId);
    let outreachNote = "";
    let campaignId: string | undefined;
    if (imported > 0) {
      const campaign = await createCampaign(agentId, "cron", { limit: batchSize });
      if (campaign) {
        campaignId = String(campaign._id);
        const { remaining, campaign: fresh } = await processCampaignSlice(String(campaign._id), {
          baseUrl,
          maxLeads: Math.min(BATCH_SLICE, batchSize),
        });
        outreachNote = ` Outreach started (batch ${batchSize}): ${fresh?.sent ?? 0} sent, ${remaining} queued.`;
      }
    }
    return {
      ok: true,
      campaignId,
      detail: `Imported ${imported} new lead${imported !== 1 ? "s" : ""}.${outreachNote}${notes.length ? ` Notes: ${notes.join("; ")}` : ""}`,
    };
  }

  if (job.action === "call_leads") {
    return dialUncalledLeads(agentId, batchSize);
  }

  if (job.action === "pause_agent") {
    // Only flip the status - outreach crons already no-op while the agent is
    // inactive, and disabling them here would also kill the resume_agent cron.
    await Agent.findByIdAndUpdate(agentId, { status: "inactive" });
    return { ok: true, detail: "Agent paused" };
  }

  if (job.action === "resume_agent") {
    // Resuming goes live just like Publish, so it must pass the same checks -
    // settings may have broken while the agent was paused.
    const preflight = await preflightCheck(agentId);
    if (!preflight.ok) {
      return { ok: false, detail: `Not resumed - fix first: ${preflight.issues.join(" ")}` };
    }
    await Agent.findByIdAndUpdate(agentId, { status: "active" });
    return { ok: true, detail: "Agent resumed" };
  }

  if (job.action === "send_report") {
    return { ok: true, detail: "Daily report emails are not set up yet — skipped." };
  }

  return { ok: true, detail: `Action '${job.action}' acknowledged` };
}

/**
 * AI-dial up to `batchSize` never-called leads with a phone number.
 * Respects max concurrent calls; stops on setup/plan/infra fatal errors.
 */
async function dialUncalledLeads(agentId: string, batchSize: number): Promise<CronRunResult> {
  const setupErr = await getVoiceSetupError(agentId);
  if (setupErr) return { ok: false, detail: `Voice isn't ready: ${setupErr}` };

  const calledIds = await Call.distinct("leadId", {
    agentId,
    isTest: { $ne: true },
    leadId: { $type: "objectId" },
  });

  const leads = await Lead.find({
    agentId,
    deletedAt: null,
    phone: { $nin: [null, ""] },
    status: { $nin: ["closed", "meeting_booked"] },
    ...(calledIds.length ? { _id: { $nin: calledIds } } : {}),
  })
    .sort({ createdAt: -1 })
    .limit(batchSize)
    .lean();

  if (!leads.length) {
    return { ok: true, detail: `No uncalled leads with a phone number (wanted up to ${batchSize}).` };
  }

  let placed = 0;
  let failed = 0;
  let skipped = 0;
  const stopRun = { current: false };

  for (const lead of leads) {
    if (stopRun.current) break;

    // Wait for a free concurrent slot (same as Voice inbox bulk dial).
    const slotErr = await waitForCallSlot(agentId);
    if (slotErr) {
      skipped += leads.length - placed - failed - skipped;
      return {
        ok: true,
        detail: `Called ${placed}/${leads.length} · ${failed} failed · stopped waiting for a free line (${slotErr})`,
      };
    }

    // Double-check live count right before dial (race with another runner).
    const slots = await callSlots(agentId);
    if (slots.live >= slots.max) {
      await sleep(4000);
      skipped++;
      continue;
    }

    const result = await placeAiCall({ agentId, lead: lead as unknown as ILead });
    if (!result.ok) {
      failed++;
      const err = result.error || "Call failed";
      if (/limit|not set up|isn't set up|configured|aren't ready|elevenlabs|not available|session failed|bridge isn't running|Monthly AI call/i.test(err)) {
        stopRun.current = true;
        return {
          ok: false,
          detail: `Called ${placed}/${leads.length} · ${failed} failed — stopped: ${err}`,
        };
      }
      continue;
    }

    placed++;
    // Give the call a moment to connect (or fail fast) before the next dial.
    await sleep(5000);
  }

  const parts = [
    `Called ${placed}/${leads.length}`,
    failed ? `${failed} failed` : null,
    skipped ? `${skipped} skipped` : null,
  ].filter(Boolean);
  return { ok: true, detail: parts.join(" · ") };
}

/**
 * Turn back on the schedules that Unpublish / Draft-create paused, and give
 * every enabled schedule a fresh nextRunAt (a stale one would fire immediately).
 *
 * Armed on Publish:
 *  - pausedByUnpublish: true (Unpublish, or created while Draft)
 *  - pausedByUnpublish missing (legacy unpublish before the flag existed)
 *  - never-run disabled jobs with pausedByUnpublish false (older Draft creates
 *    that forgot to set the flag — recover so "schedule then publish" works)
 *
 * Stay off: schedules the user switched off after a run (or after Publish).
 * Returns how many schedules are armed.
 */
export async function armSchedules(agentId: string): Promise<number> {
  await CronJob.updateMany(
    {
      agentId,
      enabled: false,
      $or: [
        { pausedByUnpublish: true },
        { pausedByUnpublish: { $exists: false } },
        { pausedByUnpublish: false, runCount: { $lte: 0 } },
      ],
    },
    { $set: { enabled: true } },
  );
  await CronJob.updateMany({ agentId }, { $set: { pausedByUnpublish: false } });
  const jobs = await CronJob.find({ agentId, enabled: true }).lean();
  await Promise.all(
    jobs.map((j) => {
      try {
        return CronJob.findByIdAndUpdate(j._id, { nextRunAt: computeNextRun(j.cronExpression) });
      } catch (err) {
        console.error(`[Cron] bad expression on ${j._id}:`, j.cronExpression, err);
        return null;
      }
    }),
  );
  return jobs.length;
}

/** Take a workspace out of live mode; its enabled schedules are paused (not forgotten). */
export async function unpublishAgent(agentId: string): Promise<void> {
  await Agent.findByIdAndUpdate(agentId, { status: "inactive" });
  await CronJob.updateMany({ agentId, enabled: true }, { $set: { enabled: false, pausedByUnpublish: true } });
}

/**
 * Continue campaigns that are pending or lost their worker (stalled).
 * One slice per campaign per tick keeps each invocation short.
 */
export async function resumeUnfinishedCampaigns(baseUrl: string): Promise<string[]> {
  const campaigns = await findResumableCampaigns();
  const notes: string[] = [];
  for (const c of campaigns) {
    const { remaining } = await processCampaignSlice(String(c._id), { baseUrl, maxLeads: BATCH_SLICE });
    notes.push(`Campaign ${c._id}: resumed, ${remaining} remaining`);
  }
  return notes;
}

/** Execute a schedule and keep a record of the run (shown when the schedule is opened). */
export async function runCronJob(
  job: CronJobLike & { _id: unknown },
  baseUrl: string,
  trigger: "schedule" | "manual",
): Promise<CronRunResult> {
  const run = await CronRun.create({ jobId: job._id, agentId: job.agentId, trigger, status: "running", startedAt: new Date() });
  let result: CronRunResult;
  try {
    result = await executeCronJob(job, baseUrl);
  } catch (err) {
    result = { ok: false, detail: err instanceof Error ? err.message : String(err) };
  }
  await CronRun.updateOne({ _id: run._id }, {
    $set: {
      status: result.ok ? "done" : "failed",
      detail: result.detail.slice(0, 1000),
      campaignId: result.campaignId ?? null,
      finishedAt: new Date(),
    },
  });
  return result;
}
