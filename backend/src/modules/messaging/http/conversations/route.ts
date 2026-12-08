// @ts-nocheck - ported from Next App Router; tighten when this module is rewritten.
import { NextResponse } from "@/shared/http/next-response";
import { connectDB } from "@/infrastructure/db/connection";
import { Conversation } from "@/infrastructure/db/models/Conversation";
import { Activity } from "@/infrastructure/db/models/Activity";
import { handleAgentReply } from "@/shared/lib/agent-reply";
import { eventEmitter } from "@/shared/events/event-bus";
import { authorizeLead, authorizeWorkspace } from "@/shared/auth/access-next";

const CHANNELS = ["email", "whatsapp", "sms", "call"];

export async function GET(req: Request) {
  await connectDB();
  const { searchParams } = new URL(req.url);
  const leadId  = searchParams.get("leadId");
  const channel = searchParams.get("channel");

  const filter: Record<string, unknown> = {};
  if (leadId) {
    const access = await authorizeLead(req, leadId);
    if (!access.ok) return access.response;
    filter.leadId = access.lead._id;
    filter.agentId = access.lead.agentId;
  } else {
    const access = await authorizeWorkspace(req, searchParams.get("agentId"));
    if (!access.ok) return access.response;
    filter.agentId = access.agentId;
  }
  if (channel) filter.channel = channel;

  const convos = await Conversation.find(filter).lean();
  return NextResponse.json(convos);
}

export async function POST(req: Request) {
  await connectDB();
  const body = await req.json().catch(() => ({}));
  const access = await authorizeLead(req, body.leadId);
  if (!access.ok) return access.response;
  const { lead } = access;
  if (!CHANNELS.includes(body.channel) || !["agent", "lead"].includes(body.role) || typeof body.content !== "string" || !body.content.trim()) {
    return NextResponse.json({ error: "channel, role and content are required" }, { status: 400 });
  }

  let convo = await Conversation.findOne({ leadId: lead._id, channel: body.channel });

  if (!convo) {
    convo = await Conversation.create({
      leadId:   lead._id,
      agentId:  lead.agentId,
      channel:  body.channel,
      messages: [],
    });
  }

  convo.messages.push({
    role:      body.role,
    content:   body.content,
    timestamp: new Date(),
    ...(body.meta && typeof body.meta === "object" ? { meta: body.meta } : {}),
  });
  await convo.save();

  // Emit event for new message
  eventEmitter.emit("message", { leadId: String(lead._id) });

  await Activity.create({
    agentId:  lead.agentId,
    leadId:   lead._id,
    leadName: lead.fullName,
    channel:  body.channel,
    event:    body.role === "agent" ? `Message sent via ${body.channel}` : `Reply received on ${body.channel}`,
    detail:   body.content.slice(0, 120),
  });

  if (body.role === "lead" && lead.agentEnabled) {
    await handleAgentReply(lead, String(lead.agentId), body.content, body.channel);
    convo = await Conversation.findOne({ leadId: lead._id, channel: body.channel });
  }

  return NextResponse.json(convo, { status: 200 });
}

export async function PATCH(req: Request) {
  await connectDB();
  const body = await req.json().catch(() => ({}));
  const access = await authorizeLead(req, body.leadId);
  if (!access.ok) return access.response;
  const { lead } = access;
  if (!CHANNELS.includes(body.channel) || typeof body.messageIndex !== "number" || !body.meta || typeof body.meta !== "object") {
    return NextResponse.json({ error: "channel, messageIndex and meta are required" }, { status: 400 });
  }

  const convo = await Conversation.findOne({ leadId: lead._id, channel: body.channel });
  if (!convo || body.messageIndex < 0 || body.messageIndex >= convo.messages.length) {
    return NextResponse.json({ error: "Message not found" }, { status: 404 });
  }

  const existingMeta = convo.messages[body.messageIndex].meta ?? {};
  convo.messages[body.messageIndex].meta = { ...existingMeta, ...body.meta };
  convo.markModified("messages");
  await convo.save();

  return NextResponse.json(convo, { status: 200 });
}
