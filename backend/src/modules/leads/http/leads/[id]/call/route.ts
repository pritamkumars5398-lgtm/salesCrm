// @ts-nocheck - ported from Next App Router; tighten when this module is rewritten.
import { NextResponse } from "@/shared/http/next-response";
import { Types } from "mongoose";
import { connectDB } from "@/infrastructure/db/connection";
import { Lead } from "@/infrastructure/db/models/Lead";
import { callSlots, customerCallError, logManualCall, placeAiCall } from "@/modules/calls/application/call.service";
import { authorizeLead } from "@/shared/auth/access-next";

/**
 * POST { mode?: "ai_call" | "manual" }
 * - ai_call (default): dial the lead through Plivo and hand the call to the ElevenLabs agent.
 * - manual: log a call the user places from their own phone.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await connectDB();
  const { id } = await params;
  if (!Types.ObjectId.isValid(id)) return NextResponse.json({ error: "Lead not found" }, { status: 404 });
  const access = await authorizeLead(req, id);
  if (!access.ok) return access.response;

  const body = await req.json().catch(() => ({}));

  const lead = access.lead;
  if (lead.deletedAt) return NextResponse.json({ error: "Lead not found" }, { status: 404 });
  if (!lead.phone) return NextResponse.json({ error: "Lead has no phone number" }, { status: 400 });

  if (body.mode === "manual") {
    const call = await logManualCall(lead);
    return NextResponse.json({ success: true, mode: "manual", call, lead: await Lead.findById(id).lean() });
  }

  // Several calls may run at once, but never more than this workspace's limit.
  const slots = await callSlots(String(lead.agentId));
  if (slots.live >= slots.max) {
    return NextResponse.json({ error: `${slots.live} call${slots.live === 1 ? " is" : "s are"} already live - the limit is ${slots.max} at once. Try again when one ends.`, busy: true }, { status: 429 });
  }

  try {
    const result = await placeAiCall({ agentId: String(lead.agentId), lead, req });
    if (!result.ok) {
      return NextResponse.json({ error: access.user.isSuperadmin ? result.error : customerCallError(result.error) }, { status: result.status });
    }
    return NextResponse.json({ success: true, mode: "ai_call", call: result.call, lead: await Lead.findById(id).lean() });
  } catch (err) {
    console.error("[LeadCall] dispatch error:", err);
    const msg = err instanceof Error ? err.message : "Failed to place call";
    return NextResponse.json({ error: access.user.isSuperadmin ? msg : customerCallError(msg) }, { status: 500 });
  }
}
