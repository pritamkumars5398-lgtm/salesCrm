// @ts-nocheck - ported from Next App Router; tighten when this module is rewritten.
/**
 * GET /api/agents/summary
 * Returns status counts (new, in_outreach, total) for every workspace the signed-in user can open.
 */
import { NextResponse } from "@/shared/http/next-response";
import mongoose from "mongoose";
import { connectDB } from "@/infrastructure/db/connection";
import { Lead } from "@/infrastructure/db/models/Lead";
import { authorizeUser } from "@/shared/auth/access-next";
import { listWorkspacesForUser } from "@/modules/workspaces/application/workspace.service";

export async function GET(req: Request) {
  await connectDB();
  const auth = await authorizeUser(req);
  if (!auth.ok) return auth.response;

  const { workspaces } = await listWorkspacesForUser(auth.user._id);
  const objectIds = workspaces.map((w) => new mongoose.Types.ObjectId(w._id));

  const agg = await Lead.aggregate([
    { $match: { agentId: { $in: objectIds }, deletedAt: null } },
    { $group: {
        _id: { agentId: "$agentId", status: "$status" },
        count: { $sum: 1 },
    }},
  ]);

  const map: Record<string, Record<string, number>> = {};
  for (const row of agg) {
    const id = String(row._id.agentId);
    if (!map[id]) map[id] = {};
    map[id][row._id.status] = row.count;
  }

  const result = objectIds.map((oid) => {
    const id = String(oid);
    const s = map[id] ?? {};
    return {
      agentId:         id,
      newCount:        s["new"]           ?? 0,
      inOutreachCount: s["in_outreach"]   ?? 0,
      repliedCount:    s["replied"]       ?? 0,
      bookedCount:     s["meeting_booked"]?? 0,
      closedCount:     s["closed"]        ?? 0,
      totalCount:      Object.values(s).reduce((a, b) => a + b, 0),
    };
  });

  return NextResponse.json(result);
}
