import { Agent } from "@/infrastructure/db/models/Agent";
import { Call } from "@/infrastructure/db/models/Call";
import { CronJob } from "@/infrastructure/db/models/CronJob";
import { CronRun } from "@/infrastructure/db/models/CronRun";
import { Lead, type ILead } from "@/infrastructure/db/models/Lead";
import { computeNextRun } from "@/shared/lib/utils/cron";
import { Campaign } from "@/infrastructure/db/models/Campaign";
import {
  createCampaign,
  processCampaignSlice,
  findResumableCampaigns,
  preflightCheck,
  stopCampaign,
  BATCH_SLICE,
} from "@/modules/campaigns/application/campaign.service";
import { runFullSync } from "@/modules/scrapers/application/apify.service";
import {
  callSlots,
  endCallByUser,
  isBatchStopError,
  placeAiCall,
  waitForCallInfraOrSettle,
  waitForCallSlot,
} from "@/modules/calls/application/call.service";
import { callPreflight } from "@/modules/calls/application/call-preflight";
import { notifyScheduleRun } from "@/modules/messaging/application/schedule-alert.service";
import { describeRun } from "@/modules/crons/application/cron-runs.service";

/** Actions that import leads (one at a time per workspace). */
const SYNC_ACTIONS = ["sync_apify", "sync_and_contact"];
/** A run still "running" after this long lost its process (restart / crash). */
const RUN_STALE_MS = 30 * 60 * 1000;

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
  /** nothing was dialled because a check failed (ElevenLabs, Plivo, credits…) - `detail` says why */
  stopped?: boolean;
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
  name?: string;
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

  const step = (detail: string) => persistRunProgress(opts?.runId, { detail });

  if (job.action === "start_outreach") {
    await step("Picking leads and checking calls (voice, phone line, credits, hours)…");
    const campaign = await createCampaign(agentId, "cron", { limit: batchSize });
    if (!campaign) return { ok: true, detail: "No eligible leads to contact - every lead with contact info was already contacted, or AI is off for them." };
    return runCampaignSlice(String(campaign._id), baseUrl, batchSize, `${campaign.total} lead${campaign.total === 1 ? "" : "s"} picked (up to ${batchSize}).`);
  }

  if (job.action === "sync_apify") {
    // Sync only: import new leads, contact nobody.
    await step("Importing new leads from your sources…");
    const { imported, notes } = await runFullSync(agentId);
    return {
      ok: true,
      detail: `Imported ${imported} new lead${imported !== 1 ? "s" : ""}. No one contacted (sync only).${notes.length ? ` Notes: ${notes.join("; ")}` : ""}`,
    };
  }

  if (job.action === "sync_and_contact") {
    // Import, then contact ONLY the leads this run imported (never older ones).
    await step("Importing new leads from your sources…");
    const { imported, importedIds, notes } = await runFullSync(agentId);
    const notesText = notes.length ? ` Notes: ${notes.join("; ")}` : "";
    const head = `Imported ${imported} new lead${imported !== 1 ? "s" : ""}.`;
    if (!importedIds.length) return { ok: true, detail: `${head} No one to contact.${notesText}` };
    const busy = await Campaign.exists({ agentId, status: { $in: ["pending", "running"] } });
    if (busy) {
      return { ok: true, detail: `${head} Another outreach is still running - the new leads wait for the next run.${notesText}` };
    }
    await step(`${head} Checking calls (voice, phone line, credits, hours) before contacting…`);
    const campaign = await createCampaign(agentId, "cron", { leadIds: importedIds.slice(0, batchSize) });
    if (!campaign) return { ok: true, detail: `${head} No one to contact.${notesText}` };
    const res = await runCampaignSlice(String(campaign._id), baseUrl, batchSize, `${head} Contacting ${campaign.total}.`);
    return { ...res, detail: `${res.detail}${notesText}` };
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

/** First slice of a schedule's campaign, with a plain summary (or why it stopped / waits). */
async function runCampaignSlice(campaignId: string, baseUrl: string, batchSize: number, head: string): Promise<CronRunResult> {
  const { remaining, campaign: fresh } = await processCampaignSlice(campaignId, {
    baseUrl,
    maxLeads: Math.min(BATCH_SLICE, batchSize),
  });
  const stopNote = fresh?.failures?.slice().reverse().find((f) => f.reason?.startsWith("Stopped: "))?.reason;
  if (fresh?.status === "stopped") {
    const why = (stopNote ?? "Stopped").replace(/^Stopped: /, "").replace(/\.+$/, "");
    const nothingSent = (fresh.sent ?? 0) + (fresh.failed ?? 0) === 0;
    return {
      ok: false,
      stopped: true,
      campaignId,
      detail: nothingSent ? `${head} ${/^Not started/.test(why) ? why : `Not started - ${why}`}` : `${head} Stopped after ${fresh.sent} sent, ${fresh.failed} failed - ${why}. The rest were put back.`,
    };
  }
  if (fresh?.waitingReason) {
    return { ok: true, campaignId, detail: `${head} Waiting - ${fresh.waitingReason} It continues by itself.` };
  }
  return {
    ok: true,
    campaignId,
    detail: `${head} ${fresh?.sent ?? 0} sent, ${fresh?.failed ?? 0} failed, ${fresh?.skipped ?? 0} skipped${remaining > 0 ? `, ${remaining} still queued (continues automatically)` : ""}. Calls show Answered / Busy / No answer once they end.`,
  };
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
  // Check everything first; if anything is wrong, dial nobody and say why.
  await persistRunProgress(runId, { detail: "Checking calls (voice, phone line, credits, hours)…" });
  const pre = await callPreflight(agentId, { ignoreAgentStatus: true });
  if (pre.state === "stop") return { ok: false, stopped: true, detail: `Not started - ${pre.reason}` };
  if (pre.state === "wait") return { ok: true, detail: `Waiting - ${pre.reason} Will try on the next run.` };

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
    agentEnabled: { $ne: false },
    doNotCall: { $ne: true },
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

    const result = await placeAiCall({ agentId, lead: lead as unknown as ILead, automated: true });
    if (!result.ok) {
      failed++;
      const err = result.error || "Call failed";
      items[i] = { ...items[i], state: "failed", what: "Call failed", error: err, at: new Date() };
      await persistRunProgress(runId, { detail: summarize(), items });
      if (isBatchStopError(err)) {
        stopRun.current = true;
        await hangupAgentLiveCalls(agentId);
        for (let j = i + 1; j < leads.length; j++) {
          if (items[j].state === "queued") {
            items[j] = { ...items[j], state: "skipped", what: `Stopped - ${err}`, at: new Date() };
            skipped++;
          }
        }
        return { ok: false, stopped: true, detail: `${summarize()} - stopped: ${err}`, items };
      }
      continue;
    }

    placed++;
    items[i] = { ...items[i], state: "contacted", what: "Dialled", error: "", at: new Date() };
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
      return { ok: false, stopped: true, detail: `${summarize()} - stopped: ${infraErr}`, items };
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
  // Runs whose process died (restart / crash) would otherwise stay "running" forever.
  await CronRun.updateMany(
    { jobId: job._id, status: "running", startedAt: { $lt: new Date(Date.now() - RUN_STALE_MS) } },
    { $set: { status: "failed", detail: "Interrupted - the server restarted or the run timed out. Leads not reached were left for the next run.", finishedAt: new Date() } },
  );

  // One run per schedule at a time; one lead sync per workspace at a time.
  const sameJobRunning = await CronRun.exists({ jobId: job._id, status: "running" });
  let busyReason: string | null = sameJobRunning ? "the previous run of this schedule is still going" : null;
  if (!busyReason && SYNC_ACTIONS.includes(job.action)) {
    const syncJobIds = await CronJob.find({ agentId: job.agentId, action: { $in: SYNC_ACTIONS } }).distinct("_id");
    if (await CronRun.exists({ jobId: { $in: syncJobIds }, status: "running", startedAt: { $gte: new Date(Date.now() - RUN_STALE_MS) } })) {
      busyReason = "another lead sync is running in this workspace";
    }
  }
  if (busyReason) {
    const detail = `Skipped - ${busyReason}.`;
    await CronRun.create({ jobId: job._id, agentId: job.agentId, trigger, status: "done", detail, startedAt: new Date(), finishedAt: new Date(), items: [] });
    return { ok: true, detail };
  }

  const run = await CronRun.create({ jobId: job._id, agentId: job.agentId, trigger, status: "running", startedAt: new Date(), items: [] });
  const jobName = job.name || "Schedule";
  // Owner email: started (don't hold the run up for the mail server).
  void notifyScheduleRun({ agentId: String(job.agentId), jobName, action: job.action, trigger, phase: "start", startedAt: run.startedAt });
  let result: CronRunResult;
  try {
    result = await executeCronJob(job, baseUrl, { runId: String(run._id) });
  } catch (err) {
    result = { ok: false, detail: err instanceof Error ? err.message : String(err) };
  }
  await CronRun.updateOne({ _id: run._id }, {
    $set: {
      status: result.stopped ? "stopped" : result.ok ? "done" : "failed",
      detail: result.detail.slice(0, 1000),
      campaignId: result.campaignId ?? null,
      ...(result.items ? { items: result.items } : {}),
      finishedAt: new Date(),
    },
  });

  // Owner email: finished / stopped / failed, with what happened to each lead.
  const finished = await CronRun.findById(run._id).lean();
  if (finished) {
    const d = await describeRun(finished).catch(() => null);
    void notifyScheduleRun({
      agentId: String(job.agentId),
      jobName,
      action: job.action,
      trigger,
      phase: "finish",
      status: finished.status === "running" ? "done" : finished.status,
      detail: finished.detail,
      leads: d?.leads ?? [],
      startedAt: finished.startedAt,
      finishedAt: finished.finishedAt ?? new Date(),
    });
  }
  return result;
}

/**
 * A schedule was switched Off or deleted: stop the outreach it started, so
 * "Off" really means nothing more goes out. Live calls finish; pending leads go back.
 */
export async function stopJobCampaigns(jobId: unknown, reason: string): Promise<number> {
  const campaignIds = await CronRun.find({ jobId, campaignId: { $ne: null } }).distinct("campaignId");
  if (!campaignIds.length) return 0;
  const open = await Campaign.find({ _id: { $in: campaignIds }, status: { $in: ["pending", "running"] } }).select("_id").lean();
  await Promise.all(open.map((c) => stopCampaign(String(c._id), reason)));
  return open.length;
}
