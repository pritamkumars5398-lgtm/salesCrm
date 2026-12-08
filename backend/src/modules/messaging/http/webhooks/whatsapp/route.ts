// @ts-nocheck — ported from Next App Router; tighten when this module is rewritten.
import { NextResponse } from "@/shared/http/next-response";
import { connectDB } from "@/infrastructure/db/connection";
import { Lead } from "@/infrastructure/db/models/Lead";
import { Conversation } from "@/infrastructure/db/models/Conversation";
import { eventEmitter } from "@/shared/events/event-bus";
import { inboundCandidateWorkspaces, findInboundLead } from "@/modules/messaging/application/inbound-routing.service";

export async function GET(req: Request) {
  try {
    await connectDB();
    const { searchParams } = new URL(req.url);
    const mode = searchParams.get("hub.mode");
    const token = searchParams.get("hub.verify_token");
    const challenge = searchParams.get("hub.challenge");
    const agentId = searchParams.get("agentId");

    if (mode === "subscribe" && token) {
      if (!agentId) {
        return new Response("Missing agentId parameter", { status: 400 });
      }
      const { Setting } = await import("@/infrastructure/db/models/Setting");
      const setting = await Setting.findOne({ agentId, key: "waVerifyToken" });
      const expectedToken = setting?.value;
      if (expectedToken && token === expectedToken) {
        console.log("[WhatsApp Webhook] Meta Verification successful!");
        return new Response(challenge, {
          status: 200,
          headers: { "Content-Type": "text/plain" },
        });
      } else {
        console.warn("[WhatsApp Webhook] Meta Verification failed: token mismatch");
        return new Response("Forbidden", { status: 403 });
      }
    }
    return new Response("Bad Request", { status: 400 });
  } catch (error) {
    console.error("[WhatsApp Webhook GET] Error:", error);
    return new Response("Internal Server Error", { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    await connectDB();
    const contentType = req.headers.get("content-type") || "";
    let payload: any = {};
    let isTwilio = false;

    if (contentType.includes("application/x-www-form-urlencoded")) {
      const textBody = await req.text();
      const params = new URLSearchParams(textBody);
      params.forEach((value, key) => {
        payload[key] = value;
      });
      if (payload.SmsSid || payload.MessageSid || payload.EventType) {
        isTwilio = true;
      }
    } else {
      payload = await req.json();
    }

    console.log("[WhatsApp Webhook] Received payload:", payload);

    // WireWeb presence check (e.g. typing)
    if (payload.event === "presence.update" || payload.event === "presence") {
      const fromNumber = payload.id || payload.from || "";
      const presence = payload.presence || ""; // "composing" | "recording" | "paused"

      if (fromNumber && presence) {
        let cleanFrom = fromNumber.replace(/\D/g, "");
        const last10 = cleanFrom.slice(-10);

        const { searchParams } = new URL(req.url);
        let agentId = searchParams.get("agentId");
        if (!agentId && payload.sessionId) {
          const { Setting } = await import("@/infrastructure/db/models/Setting");
          const setting = await Setting.findOne({ key: "waSessionId", value: payload.sessionId }).lean();
          if (setting) agentId = setting.agentId.toString();
        }

        if (agentId) {
          const lead = await Lead.findOne({
            agentId,
            $or: [
              { phone: new RegExp(last10 + "$") },
              { whatsappLid: fromNumber },
            ],
          }).lean();

          if (lead) {
            const isTyping = presence === "composing" || presence === "recording";
            eventEmitter.emit("typing", {
              leadId: lead._id.toString(),
              role: "lead",
              isTyping,
            });
            console.log(`[WhatsApp Webhook] Traced customer typing presence: ${presence} for lead: ${lead.fullName}`);
          }
        }
      }
      return NextResponse.json({ ok: true });
    }

    // Twilio Conversations typing check
    if (payload.EventType === "onTypingStarted" || payload.EventType === "onTypingEnded") {
      const isTyping = payload.EventType === "onTypingStarted";
      const identity = payload.Identity || ""; // e.g. whatsapp:+917800730968

      if (identity) {
        let cleanFrom = identity.replace("whatsapp:", "").replace(/\D/g, "");
        const last10 = cleanFrom.slice(-10);

        const { searchParams } = new URL(req.url);
        let agentId = searchParams.get("agentId");
        if (!agentId && payload.AccountSid) {
          const { Setting } = await import("@/infrastructure/db/models/Setting");
          const setting = await Setting.findOne({ key: "waSessionId", value: payload.AccountSid }).lean();
          if (setting) agentId = setting.agentId.toString();
        }

        if (agentId) {
          const lead = await Lead.findOne({
            agentId,
            $or: [
              { phone: new RegExp(last10 + "$") },
              { whatsappLid: identity }
            ]
          }).lean();

          if (lead) {
            eventEmitter.emit("typing", {
              leadId: lead._id.toString(),
              role: "lead",
              isTyping
            });
            console.log(`[Twilio Webhook] Traced participant typing: ${payload.EventType} for lead: ${lead.fullName}`);
          }
        }
      }
      return NextResponse.json({ ok: true });
    }

    const { searchParams } = new URL(req.url);
    const agentIdParam = searchParams.get("agentId");

    let from: string = "";
    let text: string = "";
    let timestamp: Date | undefined;
    let sessionId: string = "";
    let isGroup = false;
    let chat = "";
    let pushName = "";
    let sender = "";
    // Provider message id — used to drop webhook retries so a message is never stored/answered twice.
    let providerMessageId = "";

    const isMeta = payload.object === "whatsapp_business_account";

    if (isTwilio) {
      from = payload.From || "";
      if (from.startsWith("whatsapp:")) from = from.replace("whatsapp:", "");
      text = payload.Body || "";
      timestamp = new Date();
      pushName = payload.ProfileName || "";
      sessionId = payload.To || "";
      if (sessionId.startsWith("whatsapp:")) sessionId = sessionId.replace("whatsapp:", "");
      isGroup = false;
      chat = from;
      sender = from;
      providerMessageId = payload.MessageSid || payload.SmsSid || "";
    } else if (isMeta) {
      const entry = payload.entry?.[0];
      const change = entry?.changes?.[0];
      const value = change?.value;
      const message = value?.messages?.[0];

      if (!message) {
        // If it's a status update (sent/delivered/read) or not a message, return 200 OK
        return NextResponse.json({ ok: true });
      }

      from = message.from;
      providerMessageId = message.id || "";
      if (message.type === "text") {
        text = message.text?.body || "";
      } else if (message.type && message[message.type]?.caption) {
        text = message[message.type].caption;
      } else {
        text = `[Sent a ${message.type || "message"}]`;
      }

      timestamp = message.timestamp ? new Date(parseInt(message.timestamp) * 1000) : new Date();
      pushName = value.contacts?.[0]?.profile?.name || "";
      sessionId = value.metadata?.phone_number_id || "";
      isGroup = false;
      chat = from;
      sender = from;
    } else {
      // WireWeb Check if it's a message.received event
      if (payload.event !== "message.received") {
        return NextResponse.json({ ok: true }); // Acknowledge other events but ignore
      }

      from = payload.from;
      text = payload.text;
      timestamp = payload.timestamp ? new Date(payload.timestamp) : new Date();
      sessionId = payload.sessionId;
      isGroup = !!payload.isGroup;
      chat = payload.chat || "";
      pushName = payload.pushName || "";
      sender = payload.sender || "";
      providerMessageId = payload.id || payload.messageId || "";
    }

    if (payload.MediaUrl0 && !text) {
      text = "📷 Image";
    }

    if (!from || typeof text !== 'string') {
      console.log("[WhatsApp Webhook] Missing 'from' or 'text' in payload.");
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    if (!agentIdParam && !sessionId) {
      console.log("[WhatsApp Webhook] Missing 'agentId' in URL and 'sessionId' in payload.");
      return NextResponse.json({ error: "Missing routing identifier" }, { status: 400 });
    }
    // 1. Every workspace this number serves (several business lines can share one WhatsApp number).
    const candidates = await inboundCandidateWorkspaces(agentIdParam, "waSessionId", sessionId, "exact");
    if (candidates.length === 0) {
      console.log(`[WhatsApp Webhook] No workspace found for this webhook (sessionId: ${sessionId}). Ignoring.`);
      return NextResponse.json({ ok: true });
    }
    let agentId = candidates[0];

    // 2. Clean the incoming phone number to get the last 10 digits
    const cleanFrom = from.replace(/\D/g, "");
    if (cleanFrom.length < 10) {
      console.log(`[WhatsApp Webhook] Phone number too short: ${from}. Ignoring.`);
      return NextResponse.json({ ok: true });
    }
    const last10 = cleanFrom.slice(-10);

    // Ignore group messages
    if (isGroup || (chat && chat.includes("@g.us"))) {
      console.log(`[WhatsApp Webhook] Ignoring group message from: ${chat}`);
      return NextResponse.json({ ok: true });
    }

    // 3. The lead, in whichever of those workspaces has them (most recent conversation wins)
    let lead = await findInboundLead(candidates, from, "whatsapp");

    // 4. Fallback for WhatsApp Local IDs (@lid) which mask the real phone number
    let matchedByFallback = false;
    if (!lead && (from.length > 12 || (sender && sender.includes("@lid"))) && pushName) {
      const firstWord = pushName.split(" ")[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const nameRegex = new RegExp(`^${firstWord}`, "i");

      const matchingLeads = await Lead.find({
        agentId: { $in: candidates },
        deletedAt: null,
        $or: [{ firstName: nameRegex }, { fullName: nameRegex }]
      });

      if (matchingLeads.length > 0) {
        // To handle duplicates with the same name, strictly prioritize leads we've ALREADY messaged
        const leadIds = matchingLeads.map(l => l._id);
        const conversations = await Conversation.find({ leadId: { $in: leadIds }, channel: "whatsapp" });

        if (conversations.length > 0) {
          // We have an existing conversation! Link to this exact lead.
          lead = matchingLeads.find(l => l._id.toString() === conversations[0].leadId.toString()) || matchingLeads[0];
        } else {
          // If no previous conversation exists, fallback to the first matched lead
          lead = matchingLeads[0];
        }
      }

      if (lead) {
        console.log(`[WhatsApp Webhook] Fallback matched lead by pushName: '${pushName}'`);
        matchedByFallback = true;
      }
    }

    if (!lead) {
      console.log(`[WhatsApp Webhook] No matching lead found for from=${from}. Message ignored (filtered).`);
      return NextResponse.json({ ok: true });
    }

    agentId = String(lead.agentId);
    console.log(`[WhatsApp Webhook] Lead found: ${lead.fullName} (${lead._id}). Processing message...`);

    // Update Lead status and save the masked waLid if we used fallback
    let leadUpdated = false;
    // A reply moves fresh/outreach leads forward; never downgrade booked or closed leads.
    if (lead.status === "new" || lead.status === "in_outreach") {
      lead.status = "replied";
      if (lead.pipelineStage === "new" || lead.pipelineStage === "contacted") lead.pipelineStage = "replied";
      leadUpdated = true;
    }
    if (matchedByFallback && !lead.whatsappLid) {
      lead.whatsappLid = from; // Save the masked ID so future messages match instantly!
      leadUpdated = true;
    }
    if (leadUpdated) {
      await lead.save();
    }

    // Find or create Conversation
    let conversation = await Conversation.findOne({
      leadId: lead._id,
      channel: "whatsapp",
    });

    if (!conversation) {
      conversation = new Conversation({
        leadId: lead._id,
        agentId: lead.agentId, // Tie to the lead's assigned agent
        channel: "whatsapp",
        messages: [],
      });
    }

    if (providerMessageId && conversation.messages.some((m) => m.meta?.providerMessageId === providerMessageId)) {
      console.log(`[WhatsApp Webhook] Duplicate delivery of ${providerMessageId} ignored.`);
      return NextResponse.json({ ok: true });
    }

    // Emit customer typing start
    eventEmitter.emit("typing", { leadId: lead._id.toString(), role: "lead", isTyping: true });
    // Brief sleep to simulate typing
    await new Promise((resolve) => setTimeout(resolve, 1000));
    // Emit customer typing stop
    eventEmitter.emit("typing", { leadId: lead._id.toString(), role: "lead", isTyping: false });

    // Append the new message
    conversation.messages.push({
      role: "lead",
      content: text,
      timestamp: timestamp ? new Date(timestamp) : new Date(),
      meta: (payload.MediaUrl0 || providerMessageId)
        ? { ...(payload.MediaUrl0 ? { mediaUrl: payload.MediaUrl0 } : {}), ...(providerMessageId ? { providerMessageId } : {}) }
        : undefined,
    });

    await conversation.save();

    // Trigger realtime UI updates
    eventEmitter.emit("message", { leadId: lead._id.toString() });

    console.log("[WhatsApp Webhook] Successfully saved incoming message.");

    // ==========================================
    // AI AUTO-REPLY LOGIC
    // ==========================================
    if (lead.agentEnabled !== false) {
      console.log(`[WhatsApp Webhook] Triggering handleAgentReply for incoming message...`);
      const { handleAgentReply } = await import("@/shared/lib/agent-reply");
      // Fire and forget so we don't block the webhook response
      handleAgentReply(lead, agentId as string, text, "whatsapp").catch((err) => {
        console.error("[WhatsApp Webhook] handleAgentReply error:", err);
      });
    }

    return NextResponse.json({ ok: true });

  } catch (error) {
    console.error("[WhatsApp Webhook] Error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
