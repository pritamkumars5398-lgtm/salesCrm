// @ts-nocheck - ported from Next App Router; tighten when this module is rewritten.
import { NextResponse } from "@/shared/http/next-response";
import { connectDB } from "@/infrastructure/db/connection";
import { sendOutreachToLead } from "@/modules/campaigns/application/outreach.service";
import { getAppBaseUrl } from "@/modules/settings/application/settings.service";
import { authorizeLead } from "@/shared/auth/access-next";

/**
 * POST /api/leads/[id]/outreach
 * Starts outreach for one lead on its sequence's first-step channel(s) - email,
 * WhatsApp, SMS, or an AI voice call (no sequence: email, then WhatsApp, then SMS).
 *
 * Responses:
 *  200 { sent: true,  channel, subject?, body }         - delivered
 *  200 { sent: false, skipped: true, reason }           - nothing attempted (dedup/cooldown)
 *  422 { sent: false, channel?, error, subject?, body? }- generation ok but delivery failed,
 *                                                          or lead/config not usable
 */
export async function POST(
  req: Request,
  props: { params: Promise<{ id: string }> }
) {
  const params = await props.params;
  await connectDB();
  const access = await authorizeLead(req, params.id);
  if (!access.ok) return access.response;

  const body = await req.json().catch(() => ({}));

  const channel = typeof body.channel === "string" ? body.channel : undefined;
  const result = await sendOutreachToLead(params.id, {
    senderName: body.senderName,
    force: body.force !== false, // manual API calls bypass the 24h cooldown by default
    baseUrl: getAppBaseUrl(req),
    channel: channel === "email" || channel === "whatsapp" || channel === "sms" || channel === "call" ? channel : undefined,
  });

  if (result.sent) {
    return NextResponse.json({
      sent: true,
      channel: result.channel,
      subject: result.subject,
      body: result.body,
      leadId: params.id,
      status: "in_outreach",
    });
  }

  if (result.skipped) {
    return NextResponse.json({ sent: false, skipped: true, reason: result.error });
  }

  const status = result.error === "Lead not found" ? 404 : 422;
  return NextResponse.json(
    {
      sent: false,
      channel: result.channel,
      error: result.error,
      subject: result.subject,
      body: result.body,
    },
    { status }
  );
}
