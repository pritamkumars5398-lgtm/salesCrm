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
  endCallByUser,
  getVoiceSetupError,
  isInfraCallFailure,
  placeAiCall,
  waitForCallSlot,
} from "@/modules/calls/application/call.service";

const INFRA_STOP_RE =
  /limit|not set up|isn't set up|configured|aren't ready|elevenlabs|not available|session failed|bridge isn't running|Monthly AI call|plivo connection error|unable to connect|override for field/i;

async function hangupAgentLiveCalls(agentId: string) {
  const live = await Call.find({
    agentId,
    isTest: { $ne: true },
    status: { $in: ["queued", "ringing", "in_progress"] },
  })
    .select("_id")
    .lean();
  await Promise.all(live.map((c) => endCallByUser(String(c._id)).catch(() => null)));
}

/** After dial: watch ~12s for a fast ElevenLabs/bridge fail (or the call ending). */
async function waitForCallInfraOrSettle(callId: string, stop: { current: boolean }): Promise<string | null> {
  for (let i = 0; i < 6 && !stop.current; i++) {
    await sleep(2000);
    const call = await Call.findById(callId).select("status error").lean();
    if (!call) return null;
    if (isInfraCallFailure(call.error)) return call.error || "AI agent error";
    if (!["queued", "ringing", "in_progress"].includes(call.status)) return null;
  }
  const late = await Call.findById(callId).select("error").lean();
  return isInfraCallFailure(late?.error) ? late?.error || "AI agent error" : null;
}

export interface CronRunItemResult {
  leadId?: string | null;
  name: string;
  contact: string;
  state: "queued" | "working" | "contacted" | "failed" | "skipped";
  what: string;
  channel: string | null;
  error: string;
  at?: Date | null;
}

export interface CronRunResult {
  ok: boolean;
  detail: string;
  /** outreach campaign started by this run, so the UI can show its leads */
  campaignId?: string;
  /** Per-lead outcomes for call / non-campaign actions (History panel). */
  items?: CronRunItemResult[];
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
export async function executeCronJob(
  job: CronJobLike,
  baseUrl: string,
  opts?: { runId?: string },
): Promise<CronRunResult> {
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
    return dialUncalledLeads(agentId, batchSize, opts?.runId);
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

function leadLabel(lead: { fullName?: string; firstName?: string; lastName?: string; company?: string }): string {
  const name = lead.fullName || `${lead.firstName ?? ""} ${lead.lastName ?? ""}`.trim();
  return name || lead.company || "Lead";
}

async function persistRunProgress(runId: string | undefined, patch: { detail?: string; items?: CronRunItemResult[] }) {
  if (!runId) return;
  const $set: Record<string, unknown> = {};
  if (patch.detail !== undefined) $set.detail = patch.detail.slice(0, 1000);
  if (patch.items !== undefined) $set.items = patch.items;
  if (Object.keys($set).length) await CronRun.updateOne({ _id: runId }, { $set });
}

/**
 * AI-dial up to `batchSize` never-called leads with a phone number.
 * Respects max concurrent calls; stops on setup/plan/infra fatal errors.
 * Writes per-lead results onto the CronRun so History can show them live.
 */
async function dialUncalledLeads(agentId: string, batchSize: number, runId?: string): Promise<CronRunResult> {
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

  const items: CronRunItemResult[] = leads.map((lead) => ({
    leadId: String(lead._id),
    name: leadLabel(lead),
    contact: String(lead.phone || ""),
    state: "queued",
    what: "Waiting to dial",
    channel: "call",
    error: "",
    at: null,
  }));
  await persistRunProgress(runId, {
    detail: `Dialing 0/${leads.length}…`,
    items,
  });

  let placed = 0;
  let failed = 0;
  let skipped = 0;
  const stopRun = { current: false };

  const summarize = () => {
    const parts = [
      `Called ${placed}/${leads.length}`,
      failed ? `${failed} failed` : null,
      skipped ? `${skipped} skipped` : null,
    ].filter(Boolean);
    return parts.join(" · ");
  };

  for (let i = 0; i < leads.length; i++) {
    const lead = leads[i];
    if (stopRun.current) break;

    items[i] = { ...items[i], state: "working", what: "Dialing…", at: new Date() };
    await persistRunProgress(runId, { detail: `Dialing ${placed + failed + 1}/${leads.length}…`, items });

    // Wait for a free concurrent slot (same as Voice inbox bulk dial).
    const slotErr = await waitForCallSlot(agentId);
    if (slotErr) {
      for (let j = i; j < leads.length; j++) {
        if (items[j].state === "queued" || items[j].state === "working") {
          items[j] = {
            ...items[j],
            state: "skipped",
            what: `Skipped — no free line (${slotErr})`,
            at: new Date(),
          };
          skipped++;
        }
      }
      return { ok: true, detail: `${summarize()} · stopped waiting for a free line (${slotErr})`, items };
    }

    // Double-check live count right before dial (race with another runner).
    const slots = await callSlots(agentId);
    if (slots.live >= slots.max) {
      await sleep(4000);
      items[i] = { ...items[i], state: "skipped", what: "Skipped — lines busy", at: new Date() };
      skipped++;
      await persistRunProgress(runId, { detail: summarize(), items });
      continue;
    }

    const result = await placeAiCall({ agentId, lead: lead as unknown as ILead });
    if (!result.ok) {
      failed++;
      const err = result.error || "Call failed";
      items[i] = { ...items[i], state: "failed", what: "Call failed", error: err, at: new Date() };
      await persistRunProgress(runId, { detail: summarize(), items });
      if (INFRA_STOP_RE.test(err)) {
        stopRun.current = true;
        await hangupAgentLiveCalls(agentId);
        for (let j = i + 1; j < leads.length; j++) {
          if (items[j].state === "queued") {
            items[j] = { ...items[j], state: "skipped", what: `Stopped - ${err}`, at: new Date() };
            skipped++;
          }
        }
        return { ok: false, detail: `${summarize()} - stopped: ${err}`, items };
      }
      continue;
    }

    placed++;
    items[i] = { ...items[i], state: "contacted", what: "Call placed", error: "", at: new Date() };
    await persistRunProgress(runId, { detail: summarize(), items });

    // Wait for connect/fail: ElevenLabs/bridge errors must stop the batch, not keep dialing.
    const callId = result.call?._id ? String(result.call._id) : "";
    const infraErr = callId ? await waitForCallInfraOrSettle(callId, stopRun) : null;
    if (infraErr) {
      failed++;
      placed = Math.max(0, placed - 1);
      items[i] = { ...items[i], state: "failed", what: "AI agent failed", error: infraErr, at: new Date() };
      stopRun.current = true;
      await hangupAgentLiveCalls(agentId);
      for (let j = i + 1; j < leads.length; j++) {
        if (items[j].state === "queued") {
          items[j] = { ...items[j], state: "skipped", what: `Stopped - ${infraErr}`, at: new Date() };
          skipped++;
        }
      }
      await persistRunProgress(runId, { detail: summarize(), items });
      return { ok: false, detail: `${summarize()} - stopped: ${infraErr}`, items };
    }
  }

  return { ok: true, detail: summarize(), items };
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
  const run = await CronRun.create({ jobId: job._id, agentId: job.agentId, trigger, status: "running", startedAt: new Date(), items: [] });
  let result: CronRunResult;
  try {
    result = await executeCronJob(job, baseUrl, { runId: String(run._id) });
  } catch (err) {
    result = { ok: false, detail: err instanceof Error ? err.message : String(err) };
  }
  await CronRun.updateOne({ _id: run._id }, {
    $set: {
      status: result.ok ? "done" : "failed",
      detail: result.detail.slice(0, 1000),
      campaignId: result.campaignId ?? null,
      ...(result.items ? { items: result.items } : {}),
      finishedAt: new Date(),
    },
  });
  return result;
}
