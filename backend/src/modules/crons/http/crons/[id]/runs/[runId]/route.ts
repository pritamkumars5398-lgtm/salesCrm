// @ts-nocheck - ported from Next App Router; tighten when this module is rewritten.
import { NextResponse } from "@/shared/http/next-response";
import { Types } from "mongoose";
import { connectDB } from "@/infrastructure/db/connection";
import { CronRun } from "@/infrastructure/db/models/CronRun";
import { authorizeRecord } from "@/shared/auth/access-next";
import { describeRun } from "@/modules/crons/application/cron-runs.service";

/** GET - one run: every lead it picked and what happened to each (refresh while it's running). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string; runId: string }> }) {
  await connectDB();
  const { id, runId } = await params;
  const found = Types.ObjectId.isValid(runId) ? await CronRun.findOne({ _id: runId, jobId: id }).lean() : null;
  const access = await authorizeRecord(req, found, "Run not found");
  if (!access.ok) return access.response;
  return NextResponse.json(await describeRun(access.record));
}
