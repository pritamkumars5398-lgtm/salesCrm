// @ts-nocheck — ported from Next App Router; tighten when this module is rewritten.
import { NextResponse } from "@/shared/http/next-response";
import { connectDB } from "@/infrastructure/db/connection";
import { Lead } from "@/infrastructure/db/models/Lead";
import { Meeting } from "@/infrastructure/db/models/Meeting";
import { Activity } from "@/infrastructure/db/models/Activity";
import { authorizeWorkspace } from "@/shared/auth/access-next";

export async function GET(req: Request) {
  await connectDB();
  const { searchParams } = new URL(req.url);
  const access = await authorizeWorkspace(req, searchParams.get("agentId"));
  if (!access.ok) return access.response;
  const agentId = access.agentId;

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const weekStart = new Date();
  weekStart.setDate(weekStart.getDate() - 7);

  const [
    totalLeads,
    inOutreach,
    replied,
    meetingsThisWeek,
    recentLeads,
    recentActivity,
  ] = await Promise.all([
    Lead.countDocuments({ agentId, deletedAt: null }),
    Lead.countDocuments({ agentId, status: "in_outreach", deletedAt: null }),
    Lead.countDocuments({ agentId, status: "replied", deletedAt: null }),
    Meeting.countDocuments({ agentId, scheduledAt: { $gte: weekStart } }),
    Lead.find({ agentId, deletedAt: null }).sort({ createdAt: -1 }).limit(5).lean(),
    Activity.find({ agentId }).sort({ createdAt: -1 }).limit(10).lean(),
  ]);

  return NextResponse.json({
    stats: { totalLeads, inOutreach, replied, meetingsThisWeek },
    recentLeads,
    recentActivity,
  });
}
