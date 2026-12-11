// @ts-nocheck - ported from Next App Router; tighten when this module is rewritten.
import { NextResponse } from "@/shared/http/next-response";
import { Types } from "mongoose";
import { connectDB } from "@/infrastructure/db/connection";
import { Setting } from "@/infrastructure/db/models/Setting";
import { Usage } from "@/infrastructure/db/models/Usage";
import { Conversation } from "@/infrastructure/db/models/Conversation";
import { currentMonth } from "@/shared/lib/utils/date";
import { checkUsageLimit } from "@/shared/lib/usage-check";
import twilio from "twilio";
import { authorizeWorkspace } from "@/shared/auth/access-next";

const WA_CUSTOMER_WINDOW_MS = 24 * 60 * 60 * 1000;

async function whatsappNeedsTemplate(agentId: string, leadId?: string): Promise<boolean> {
  if (!leadId || !Types.ObjectId.isValid(leadId)) return true;
  const convo = await Conversation.findOne({
    agentId,
    leadId,
    channel: "whatsapp",
  }).select("messages.role messages.timestamp").lean();
  const msgs = (convo?.messages ?? []) as { role?: string; timestamp?: Date }[];
  let lastLeadAt = 0;
  for (const m of msgs) {
    if (m.role !== "lead") continue;
    const t = m.timestamp ? new Date(m.timestamp).getTime() : 0;
    if (Number.isFinite(t) && t > lastLeadAt) lastLeadAt = t;
  }
  if (!lastLeadAt) return true;
  return Date.now() - lastLeadAt > WA_CUSTOMER_WINDOW_MS;
}

export async function POST(req: Request) {
  try {
    await connectDB();
    const {
      agentId: requestedAgentId,
      leadId,
      to,
      text,
      templateName,
      templateLanguage,
      templateParams,
    } = await req.json() as {
      agentId?: string;
      leadId?: string;
      to?: string;
      text?: string;
      templateName?: string;
      templateLanguage?: string;
      templateParams?: string[];
    };
    const access = await authorizeWorkspace(req, requestedAgentId);
    if (!access.ok) return access.response;
    const agentId = access.agentId;

    const usingTemplate = !!(templateName && String(templateName).trim());
    if (!to || (!text && !usingTemplate)) {
      return NextResponse.json({ error: "to and text (or templateName) required" }, { status: 400 });
    }

    const canSend = await checkUsageLimit(agentId, "messagesSent", 1);
    if (!canSend) {
      return NextResponse.json({ error: "Plan limit exceeded for WhatsApp messages." }, { status: 403 });
    }

    // 1. Remove all non-digit characters (including spaces, dashes, '+', etc.)
    let cleanTo = to.replace(/\D/g, "");
    
    // 2. Remove leading '0' if the user entered it (e.g. 07366832927 -> 7366832927)
    if (cleanTo.startsWith("0") && cleanTo.length === 11) {
      cleanTo = cleanTo.substring(1);
    }

    // 3. Auto-append India country code '91' if the number is exactly 10 digits
    if (cleanTo.length === 10) {
      cleanTo = "91" + cleanTo;
    }

    console.log("[WhatsApp] Preparing to send message...");
    console.log("[WhatsApp] Original To:", to, " | Cleaned To:", cleanTo);

    // Fetch WA credentials
    const keys = ["waProvider", "waApiKey", "waSessionId", "twilioPhoneNumber"];
    const rows = await Setting.find({ agentId, key: { $in: keys } }).lean();
    const m: Record<string, string> = {};
    rows.forEach((r) => { m[r.key] = r.value; });

    const provider = m.waProvider || "WireWeb";
    const apiKey = m.waApiKey;
    const sessionId = m.waSessionId;
    const twilioPhoneNumber = m.twilioPhoneNumber;

    if (!apiKey || !sessionId) {
      return NextResponse.json(
        { error: "WhatsApp not configured. Go to Settings → WhatsApp and fill in API Key/Access Token and Session ID/Phone Number ID." },
        { status: 400 }
      );
    }
    if (provider === "Twilio" && !twilioPhoneNumber) {
      return NextResponse.json(
        { error: "Twilio WhatsApp Number not configured in Settings." },
        { status: 400 }
      );
    }

    let response;
    if (provider === "Twilio") {
      console.log(`[WhatsApp] Sending Payload to Twilio from: ${twilioPhoneNumber}`);
      try {
        const client = twilio(sessionId, apiKey);
        const isMediaUrl = text.startsWith("http") && /\.(jpeg|jpg|gif|png|webp|pdf|doc|docx)/i.test(text);
        const payload: any = {
          from: `whatsapp:${twilioPhoneNumber}`,
          to: `whatsapp:+${cleanTo}`,
        };
        if (isMediaUrl) {
          payload.mediaUrl = [text];
        } else {
          payload.body = text;
        }
        const msg = await client.messages.create(payload);
        console.log(`[WhatsApp] Twilio Success Response: MSG SID ${msg.sid}`);
        
        // Increment usage
        const month = currentMonth();
        await Usage.findOneAndUpdate(
          { agentId, month },
          { $inc: { messagesSent: 1 } },
          { upsert: true }
        );

        return NextResponse.json({ ok: true });
      } catch (err: any) {
        console.error(`[WhatsApp] Twilio Error:`, err);
        return NextResponse.json({ error: `Twilio API error: ${err.message}` }, { status: 500 });
      }
    } else if (provider === "Meta Cloud API") {
      // Free-form only inside Meta's 24h customer-care window (after the lead replies).
      if (!usingTemplate && await whatsappNeedsTemplate(agentId, leadId)) {
        return NextResponse.json(
          {
            error: "WhatsApp template required. The lead hasn't replied yet (or the 24h window expired). Send an approved template until they reply.",
            code: "WA_TEMPLATE_REQUIRED",
          },
          { status: 400 },
        );
      }
      if (usingTemplate) {
        const params = Array.isArray(templateParams) ? templateParams.map((p) => String(p ?? "")) : [];
        const payload = {
          messaging_product: "whatsapp",
          to: cleanTo,
          type: "template",
          template: {
            name: String(templateName).trim(),
            language: { code: (templateLanguage || "en_US").trim() || "en_US" },
            ...(params.length > 0
              ? {
                  components: [
                    {
                      type: "body",
                      parameters: params.map((t) => ({ type: "text", text: t || "-" })),
                    },
                  ],
                }
              : {}),
          },
        };
        console.log("[WhatsApp] Sending template to Meta:", payload);
        response = await fetch(`https://graph.facebook.com/v20.0/${sessionId}/messages`, {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        });
      } else {
      const isMediaUrl = text.startsWith("http") && /\.(jpeg|jpg|gif|png|webp|pdf|doc|docx)/i.test(text);
      const payload = isMediaUrl ? {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: cleanTo,
        type: /\.(pdf|doc|docx)/i.test(text) ? "document" : "image",
        [/\.(pdf|doc|docx)/i.test(text) ? "document" : "image"]: {
          link: text
        }
      } : {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: cleanTo,
        type: "text",
        text: {
          preview_url: false,
          body: text,
        },
      };
      console.log("[WhatsApp] Sending Payload to Meta:", payload);
      response = await fetch(`https://graph.facebook.com/v20.0/${sessionId}/messages`, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });
      }
    } else {
      if (usingTemplate) {
        return NextResponse.json(
          { error: "WhatsApp templates are only supported with Meta Cloud API. Switch provider in Settings → WhatsApp." },
          { status: 400 }
        );
      }
      const isMediaUrl = text.startsWith("http") && /\.(jpeg|jpg|gif|png|webp|pdf|doc|docx)/i.test(text);
      const isDoc = /\.(pdf|doc|docx)/i.test(text);
      const payload = isMediaUrl ? {
        sessionId: sessionId,
        to: cleanTo,
        [isDoc ? "document" : "image"]: text,
        caption: isDoc ? "📄 Document" : "📷 Image",
      } : {
        sessionId: sessionId,
        to: cleanTo,
        text: text,
      };
      console.log("[WhatsApp] Sending Payload to WireWeb:", payload);
      response = await fetch("https://app.wireweb.co.in/api/v1/messages", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });
    }

    if (!response.ok) {
      const errorText = await response.text();
      console.error(`[WhatsApp] ${provider} Error Response:`, errorText);
      // Never pass the provider's status on: a 401 from WhatsApp means *its* key or
      // session is bad, but the browser would read it as "your login expired".
      const providerAuth = response.status === 401 || response.status === 403;
      const error = providerAuth
        ? "WhatsApp couldn't send: the WhatsApp connection was rejected (its session may have expired). Ask your admin to reconnect WhatsApp."
        : `${provider} API error: ${errorText}`;
      return NextResponse.json({ error }, { status: 502 });
    }

    console.log(`[WhatsApp] ${provider} Success Response: 200 OK`);
    
    // Increment usage
    const month = currentMonth();
    await Usage.findOneAndUpdate(
      { agentId, month },
      { $inc: { messagesSent: 1 } },
      { upsert: true }
    );

    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: `Failed to send WhatsApp: ${message}` }, { status: 500 });
  }
}
