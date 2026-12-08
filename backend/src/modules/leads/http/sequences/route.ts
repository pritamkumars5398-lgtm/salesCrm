// @ts-nocheck - ported from Next App Router; tighten when this module is rewritten.
import { NextResponse } from "@/shared/http/next-response";
import { connectDB } from "@/infrastructure/db/connection";
import { Sequence } from "@/infrastructure/db/models/Sequence";
import { authorizeWorkspace } from "@/shared/auth/access-next";

export async function GET(req: Request) {
  await connectDB();
  const { searchParams } = new URL(req.url);
  const access = await authorizeWorkspace(req, searchParams.get("agentId"));
  if (!access.ok) return access.response;
  // Newest first so a single-sequence UI always loads the latest saved version,
  // even if older duplicate sequences exist from before the upsert fix.
  const sequences = await Sequence.find({ agentId: access.agentId }).sort({ updatedAt: -1 }).lean();
  return NextResponse.json(sequences);
}

export async function POST(req: Request) {
  await connectDB();
  const body = await req.json().catch(() => ({}));
  const access = await authorizeWorkspace(req, body.agentId, { minRole: "admin" });
  if (!access.ok) return access.response;
  const { _id, agentId, ...fields } = body;
  void _id; void agentId;
  // Same "active" sequence the UI and outreach use: the most recently updated one.
  const sequence = await Sequence.findOneAndUpdate(
    { agentId: access.agentId },
    { ...fields, agentId: access.agentId },
    { upsert: true, new: true, sort: { updatedAt: -1 } }
  );
  return NextResponse.json(sequence, { status: 200 });
}
