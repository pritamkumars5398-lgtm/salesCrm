// Shared by Run history, the floating "running now" panel and the finish email.
import { Campaign } from "@/infrastructure/db/models/Campaign";
import { CronJob } from "@/infrastructure/db/models/CronJob";
import { CronRun, type ICronRunItem } from "@/infrastructure/db/models/CronRun";
import { Lead } from "@/infrastructure/db/models/Lead";
import { Activity } from "@/infrastructure/db/models/Activity";

export type LeadState = "queued" | "working" | "contacted" | "not_reached" | "failed" | "skipped";

/** Call results that mean nobody was reached - the lead must not read "Contacted". */
const NOT_REACHED_EVENTS = new Set(["Call Busy", "Call Not Answered", "AI Call Failed", "Call Canceled"]);
const IN_CALL_EVENTS = new Set(["AI Call Started"]);

/** Move a "contacted" (dialled) lead to its real outcome from the latest call activity. */
function callOutcomeState(state: LeadState, act?: { channel: string; event: string }): LeadState {
  if (state !== "contacted" || !act || act.channel !== "call") return state;
  if (NOT_REACHED_EVENTS.has(act.event)) return "not_reached";
  if (IN_CALL_EVENTS.has(act.event)) return "working";
  return state;
}

export interface RunLeadRow {
  _id: string;
  name: string;
  company: string;
  contact: string;
  state: LeadState;
  what: string;
  channel: string | null;
  at: Date | null;
  error: string;
}

export interface RunDescription {
  run: { _id: string; status: string; detail: string; startedAt: Date; finishedAt?: Date };
  campaign: { status: string; total: number; sent: number; failed: number; skipped: number; waitingReason?: string | null } | null;
  leads: RunLeadRow[];
}

/** One run: every lead it picked and what happened to each (live while running). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function describeRun(run: any): Promise<RunDescription> {
  const campaign = run.campaignId ? await Campaign.findById(run.campaignId).lean() : null;
  if (!campaign) {
    // Call / non-campaign runs store per-lead outcomes on the CronRun itself.
    const items: ICronRunItem[] = Array.isArray(run.items) ? run.items : [];
    const itemLeadIds = items.map((it) => it.leadId).filter(Boolean);
    const itemActs = itemLeadIds.length
      ? await Activity.find({ leadId: { $in: itemLeadIds }, channel: "call", createdAt: { $gte: run.startedAt } })
          .sort({ createdAt: -1 }).select("leadId channel event createdAt").lean()
      : [];
    const latestCall = new Map<string, { channel: string; event: string; at: Date }>();
    for (const a of itemActs) {
      const key = String(a.leadId);
      if (!latestCall.has(key)) latestCall.set(key, { channel: a.channel, event: a.event, at: a.createdAt });
    }
    return ({
      run: {
        _id: String(run._id),
        status: run.status,
        detail: run.detail,
        startedAt: run.startedAt,
        finishedAt: run.finishedAt,
      },
      campaign: null,
      leads: items.map((it: ICronRunItem, idx: number) => ({
        _id: it.leadId ? String(it.leadId) : `item-${idx}`,
        name: it.name || "-",
        company: "",
        contact: it.contact || "",
        state: callOutcomeState(it.state || "queued", it.leadId ? latestCall.get(String(it.leadId)) : undefined),
        what: (it.leadId && latestCall.get(String(it.leadId))?.event) || it.what || "",
        channel: it.channel ?? null,
        at: it.at ?? null,
        error: it.error || "",
      })),
    });
  }

  const [leads, activities] = await Promise.all([
    Lead.find({ _id: { $in: campaign.leadIds } })
      .select("fullName firstName lastName company phone email outreachStatus lastOutreachError lastContactedAt status")
      .lean(),
    Activity.find({ leadId: { $in: campaign.leadIds }, createdAt: { $gte: run.startedAt } })
      .sort({ createdAt: -1 }).select("leadId channel event createdAt").lean(),
  ]);
  const failureByLead = new Map(campaign.failures.map((f) => [String(f.leadId), f.reason]));
  const latestActivity = new Map<string, { channel: string; event: string; at: Date }>();
  for (const a of activities) {
    const key = String(a.leadId);
    if (!latestActivity.has(key)) latestActivity.set(key, { channel: a.channel, event: a.event, at: a.createdAt });
  }

  const rows = leads.map((l) => {
    const key = String(l._id);
    const contactedThisRun = !!l.lastContactedAt && l.lastContactedAt >= run.startedAt;
    let state: LeadState = "queued";
    if (l.outreachStatus === "sending") state = "working";
    else if (failureByLead.has(key) || (l.outreachStatus === "failed" && !contactedThisRun)) state = "failed";
    else if (contactedThisRun || (l.outreachStatus === "sent" && latestActivity.has(key))) state = "contacted";
    else if (l.outreachStatus !== "pending") state = "skipped";
    const act = latestActivity.get(key);
    state = callOutcomeState(state, act);
    return {
      _id: key,
      name: l.fullName || `${l.firstName ?? ""} ${l.lastName ?? ""}`.trim(),
      company: l.company ?? "",
      contact: l.phone || l.email || "",
      state,
      what: act ? `${act.event}` : state === "queued" ? "Waiting for its turn" : state === "skipped" ? "Skipped (contacted in the last 24h, or already in progress)" : "",
      channel: act?.channel ?? null,
      at: act?.at ?? null,
      error: state === "failed" ? failureByLead.get(key) || l.lastOutreachError || "" : "",
    };
  });
  const order: Record<LeadState, number> = { working: 0, queued: 1, failed: 2, not_reached: 3, contacted: 4, skipped: 5 };
  rows.sort((a, b) => order[a.state] - order[b.state] || a.name.localeCompare(b.name));

  return ({
    run: { _id: String(run._id), status: run.status, detail: run.detail, startedAt: run.startedAt, finishedAt: run.finishedAt },
    campaign: { waitingReason: campaign.waitingReason ?? null, status: campaign.status, total: campaign.total, sent: campaign.sent, failed: campaign.failed, skipped: campaign.skipped },
    leads: rows,
  });
}

const RECENT_MS = 2 * 60 * 1000;

/**
 * Runs to show in the floating panel: running now, still contacting leads, or
 * finished in the last 2 minutes (so the result stays on screen briefly).
 */
export async function listLiveRuns(agentId: string) {
  const since = new Date(Date.now() - RECENT_MS);
  const liveCampaigns = await Campaign.find({ agentId, status: { $in: ["pending", "running"] } }).distinct("_id");
  const runs = await CronRun.find({
    agentId,
    $or: [
      { status: "running" },
      { finishedAt: { $gte: since } },
      ...(liveCampaigns.length ? [{ campaignId: { $in: liveCampaigns } }] : []),
    ],
  }).sort({ startedAt: -1 }).limit(5).lean();
  const jobs = await CronJob.find({ _id: { $in: runs.map((r) => r.jobId) } }).select("name action").lean();
  const jobById = new Map(jobs.map((j) => [String(j._id), j]));
  return Promise.all(runs.map(async (r) => {
    const d = await describeRun(r);
    const job = jobById.get(String(r.jobId));
    const live = r.status === "running" || (d.campaign && ["pending", "running"].includes(d.campaign.status));
    const now = d.leads.find((l) => l.state === "working");
    return {
      ...d.run,
      jobId: String(r.jobId),
      jobName: job?.name ?? "Schedule",
      action: job?.action ?? "",
      trigger: r.trigger,
      live: !!live,
      doing: live
        ? d.campaign?.waitingReason
          ? `Waiting - ${d.campaign.waitingReason}`
          : now
            ? `${now.what || "Working on"} ${now.name}`.trim()
            : d.run.detail || "Starting…"
        : d.run.detail,
      campaign: d.campaign,
      leads: d.leads.slice(0, 50),
    };
  }));
}
