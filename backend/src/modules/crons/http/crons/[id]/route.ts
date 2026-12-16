// @ts-nocheck - ported from Next App Router; tighten when this module is rewritten.
import { NextResponse } from "@/shared/http/next-response";
import { Types } from "mongoose";
import { connectDB } from "@/infrastructure/db/connection";
import { CronJob } from "@/infrastructure/db/models/CronJob";
import { computeNextRun, isValidCron } from "@/shared/lib/utils/cron";
import { authorizeRecord } from "@/shared/auth/access-next";
import { Agent } from "@/infrastructure/db/models/Agent";
import { stopJobCampaigns } from "@/modules/crons/application/cron.service";

async function load(req: Request, id: string) {
  const job = Types.ObjectId.isValid(id) ? await CronJob.findById(id).lean() : null;
  return authorizeRecord(req, job, "Not found", { minRole: "admin" });
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await connectDB();
  const { id } = await params;
  const access = await load(req, id);
  if (!access.ok) return access.response;
  const body = await req.json().catch(() => ({}));

  const update: Record<string, unknown> = {};
  if (typeof body.name === "string" && body.name.trim()) update.name = body.name.trim().slice(0, 120);
  if (typeof body.action === "string") {
    const ACTIONS = ["start_outreach", "sync_apify", "sync_and_contact", "call_leads", "send_report", "pause_agent", "resume_agent"];
    if (!ACTIONS.includes(body.action)) {
      return NextResponse.json({ error: "That action is not valid." }, { status: 400 });
    }
    update.action = body.action;
  }
  if (body.batchSize !== undefined) {
    const n = typeof body.batchSize === "number" ? body.batchSize : parseInt(String(body.batchSize), 10);
    if (!Number.isFinite(n) || n < 1 || n > 100) {
      return NextResponse.json({ error: "Batch size must be between 1 and 100." }, { status: 400 });
    }
    update.batchSize = Math.round(n);
  }
  if (typeof body.enabled === "boolean") {
    if (body.enabled === true) {
      const agent = await Agent.findById(access.record.agentId).select("status").lean();
      if (!agent || agent.status !== "active") {
        return NextResponse.json(
          { error: "Publish the agent first — schedules only run while the workspace is live." },
          { status: 400 },
        );
      }
      update.enabled = true;
      update.pausedByUnpublish = false;
    } else {
      // Explicit user pause — Publish must not flip it back on.
      update.enabled = false;
      update.pausedByUnpublish = false;
    }
  }
  const expression = typeof body.cronExpression === "string" ? body.cronExpression : access.record.cronExpression;
  if (typeof body.cronExpression === "string" || body.enabled === true) {
    if (!isValidCron(String(expression))) {
      return NextResponse.json({ error: "That schedule (cron expression) is not valid." }, { status: 400 });
    }
    try {
      update.cronExpression = expression;
      update.nextRunAt = computeNextRun(expression);
    } catch {
      return NextResponse.json({ error: "That schedule (cron expression) is not valid." }, { status: 400 });
    }
  }
  const job = await CronJob.findByIdAndUpdate(id, update, { new: true, runValidators: true }).lean();
  if (!job) return NextResponse.json({ error: "Not found" }, { status: 404 });
  // Off means off: stop outreach this schedule already started (live calls finish).
  if (update.enabled === false) await stopJobCampaigns(job._id, "the schedule was switched off");
  return NextResponse.json(job);
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await connectDB();
  const { id } = await params;
  const access = await load(req, id);
  if (!access.ok) return access.response;
  const { searchParams } = new URL(req.url);
  const resetLeads = searchParams.get("resetLeads") === "true";

  const job = await CronJob.findByIdAndDelete(id).lean();
  if (job) await stopJobCampaigns(job._id, "the schedule was deleted");
  let resetCount = 0;

  if (resetLeads && job) {
    const { Lead } = await import("@/infrastructure/db/models/Lead");
    const result = await Lead.updateMany(
      { agentId: job.agentId, status: "in_outreach" },
      { $set: { status: "new", pipelineStage: "new" } }
    );
    resetCount = result.modifiedCount;
  }

  return NextResponse.json({ success: true, resetCount });
}
