// @ts-nocheck - ported from Next App Router; tighten when this module is rewritten.
import { NextResponse } from "@/shared/http/next-response";
import { authorizeLead } from "@/shared/auth/access-next";
import { syncLeadEmails } from "@/modules/messaging/application/email-sync.service";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const leadId = searchParams.get("leadId");

  if (!leadId) {
    return NextResponse.json({ error: "leadId is required" }, { status: 400 });
  }

  const access = await authorizeLead(req, leadId);
  if (!access.ok) return access.response;

  const result = await syncLeadEmails(leadId);
  if (!result.success && result.error) {
    return NextResponse.json({ error: result.error }, { status: result.statusCode ?? 500 });
  }

  return NextResponse.json({
    success: true,
    count: result.count,
    messages: result.messages,
    ...(result.status ? { status: result.status } : {}),
  });
}
