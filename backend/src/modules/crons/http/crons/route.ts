// @ts-nocheck - ported from Next App Router; tighten when this module is rewritten.
import { NextResponse } from "@/shared/http/next-response";
import { connectDB } from "@/infrastructure/db/connection";
import { Agent } from "@/infrastructure/db/models/Agent";
import { CronJob } from "@/infrastructure/db/models/CronJob";
import { computeNextRun, isValidCron } from "@/shared/lib/utils/cron";
import { authorizeWorkspace } from "@/shared/auth/access-next";

const ACTIONS = ["start_outreach", "sync_apify", "sync_and_contact", "call_leads", "send_report", "pause_agent", "resume_agent"];
const BATCH_ACTIONS = new Set(["start_outreach", "sync_and_contact", "call_leads"]);

function clampBatchSize(raw: unknown, action: string): number {
  if (!BATCH_ACTIONS.has(action)) return 10;
  const n = typeof raw === "number" ? raw : parseInt(String(raw ?? ""), 10);
  if (!Number.isFinite(n)) return 10;
  return Math.min(100, Math.max(1, Math.round(n)));
}

export async function GET(req: Request) {
  await connectDB();
  const { searchParams } = new URL(req.url);
  const access = await authorizeWorkspace(req, searchParams.get("agentId"));
  if (!access.ok) return access.response;
  const jobs = await CronJob.find({ agentId: access.agentId }).sort({ createdAt: -1 }).lean();
  return NextResponse.json(jobs);
}

export async function POST(req: Request) {
  await connectDB();
  const body = await req.json().catch(() => ({}));
  const access = await authorizeWorkspace(req, body.agentId, { minRole: "admin" });
  if (!access.ok) return access.response;
  if (!body.name || !body.cronExpression || !ACTIONS.includes(body.action)) {
    return NextResponse.json({ error: "name, cronExpression and a valid action are required" }, { status: 400 });
  }
  if (!isValidCron(String(body.cronExpression))) {
    return NextResponse.json({ error: "That schedule (cron expression) is not valid." }, { status: 400 });
  }
  let nextRunAt: Date;
  try {
    nextRunAt = computeNextRun(body.cronExpression);
  } catch {
    return NextResponse.json({ error: "That schedule (cron expression) is not valid." }, { status: 400 });
  }

  // While Draft, save paused but marked so Publish will arm it. Do not treat this
  // like a user turning the schedule off (that clears pausedByUnpublish).
  const agent = await Agent.findById(access.agentId).select("status").lean();
  const live = agent?.status === "active";
  const enabled = live && body.enabled !== false;
  const pausedByUnpublish = !enabled;
  const batchSize = clampBatchSize(body.batchSize, body.action);

  const job = await CronJob.create({
    agentId: access.agentId,
    name: String(body.name).slice(0, 120),
    cronExpression: body.cronExpression,
    action: body.action,
    batchSize,
    enabled,
    pausedByUnpublish,
    nextRunAt,
  });
  return NextResponse.json(job, { status: 201 });
}
