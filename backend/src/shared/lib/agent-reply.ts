import { Lead } from "@/infrastructure/db/models/Lead";
import { Conversation } from "@/infrastructure/db/models/Conversation";
import { Setting } from "@/infrastructure/db/models/Setting";
import { Activity } from "@/infrastructure/db/models/Activity";
import { Agent } from "@/infrastructure/db/models/Agent";
import { Usage } from "@/infrastructure/db/models/Usage";
import { currentMonth } from "@/shared/lib/utils/date";
import { getEmailConfig, sendEmail } from "@/infrastructure/providers/email.provider";
import { eventEmitter } from "@/shared/events/event-bus";
import { checkUsageLimit } from "@/shared/lib/usage-check";
import { getWhatsAppConfig } from "@/modules/settings/application/settings.service";
import { sendWhatsAppMessage } from "@/modules/messaging/application/whatsapp.service";
import { sendSms } from "@/modules/messaging/application/sms.service";
import { callGroq } from "@/modules/ai/application/ai.service";
import { getPlaybook, businessBrief, leadAiContext, aiFillInstructions, applyAiFieldValues } from "@/modules/settings/application/playbook.service";
import { findKnowledge } from "@/modules/knowledge/application/knowledge.service";
import { getFieldDefs } from "@/modules/leads/application/lead-groups.service";
import { getLeadHistory, historyPromptBlock } from "@/modules/leads/application/lead-history.service";
import { notifyOwnerOfInterest, notifyOwnerOfReply } from "@/modules/messaging/application/owner-alert.service";

export async function handleAgentReply(
  lead: any,
  agentId: string,
  clientMessageContent: string,
  channel: string = "email"
) {
  try {
    eventEmitter.emit("typing", { leadId: lead._id.toString(), role: "agent", isTyping: true });
    // Check if agent is published
    const agent = await Agent.findById(agentId).lean();
    if (!agent || agent.deletedAt || agent.status === "inactive") {
      console.warn(`[Auto Agent Reply] Skipped because agent is inactive/unpublished (agentId=${agentId})`);
      return;
    }

    const usageField = channel === "email" ? "emailsSent" : channel === "sms" ? "smsSent" : "messagesSent";
    const canReply = await checkUsageLimit(agentId, usageField, 1);
    if (!canReply) {
      console.warn(`[Auto Agent Reply] Skipped because ${usageField} limit is exhausted (agentId=${agentId})`);
      return;
    }

    // 1. WhatsApp "typing…" indicator while the reply is written
    const settingsRows = await Setting.find({ agentId, key: { $in: ["waProvider", "waApiKey", "waSessionId", "calendlyLink"] } }).lean();
    const settingsMap: Record<string, string> = {};
    settingsRows.forEach((r) => { settingsMap[r.key] = r.value; });

    if (channel === "whatsapp") {
      const waProvider = settingsMap.waProvider || "WireWeb";
      const waApiKey = settingsMap.waApiKey || "";
      const waSessionId = settingsMap.waSessionId || "";
      if (waProvider === "WireWeb" && waApiKey && waSessionId) {
        let phone = lead.phone ? lead.phone.replace(/\D/g, "") : "";
        if (phone && phone.length === 10) phone = "91" + phone;
        const targetNumber = phone || lead.whatsappLid;
        if (targetNumber) {
          const { sendWhatsAppPresence } = await import("@/modules/messaging/application/whatsapp.service");
          sendWhatsAppPresence(
            { provider: waProvider, apiKey: waApiKey, sessionId: waSessionId },
            targetNumber,
            "composing"
          ).catch((e) => console.error("Error setting composing status:", e));
        }
      }
    }

    // 2. Write the reply (same function practice mode uses)
    const parsed = await writeAgentReply(lead, agentId, clientMessageContent, channel);

    // Tell the business owner when the lead shows clear interest (whether or not our reply goes out).
    if (channel === "whatsapp" || channel === "email" || channel === "sms") {
      if (parsed.interested === true && parsed.status !== "closed") {
        await notifyOwnerOfInterest({
          agentId, lead, channel: channel as "whatsapp" | "email" | "sms",
          reason: parsed.interestReason ? String(parsed.interestReason).slice(0, 200) : "Replied with interest",
          said: clientMessageContent,
        });
      } else if (parsed.status !== "closed") {
        await notifyOwnerOfReply({
          agentId, lead, channel: channel as "whatsapp" | "email" | "sms",
          reason: "Replied to your outreach",
          said: clientMessageContent,
        });
      }
    }

    // 5. Deliver first - only record the reply as sent once the provider accepted it.
    const savedContent = (channel === "email" && parsed.subject)
      ? `Subject: ${parsed.subject}\n\n${parsed.body}`
      : parsed.body;

    let deliveryError: string | null = null;
    try {
      if (channel === "email") {
        if (!lead.email) throw new Error("Lead has no email address");
        const emailConfig = await getEmailConfig(agentId);
        if (!emailConfig) throw new Error("Email is not configured");
        await sendEmail(emailConfig, lead.email, parsed.subject || "Follow up", parsed.body);
        await Usage.findOneAndUpdate({ agentId, month: currentMonth() }, { $inc: { emailsSent: 1 } }, { upsert: true });
      } else if (channel === "whatsapp") {
        const waCfg = await getWhatsAppConfig(agentId);
        if (!waCfg) throw new Error("WhatsApp is not configured");
        const target = lead.phone || lead.whatsappLid;
        if (!target) throw new Error("Lead has no WhatsApp number");
        await sendWhatsAppMessage(waCfg, target, parsed.body);
        await Usage.findOneAndUpdate({ agentId, month: currentMonth() }, { $inc: { messagesSent: 1 } }, { upsert: true });
      } else if (channel === "sms") {
        if (!lead.phone) throw new Error("Lead has no phone number");
        await sendSms(agentId, lead.phone, parsed.body); // counts usage itself
      }
    } catch (err) {
      deliveryError = err instanceof Error ? err.message : String(err);
    }

    if (deliveryError) {
      console.error(`[Auto Agent Reply] Delivery failed on ${channel}:`, deliveryError);
      await Activity.create({
        agentId,
        leadId: lead._id,
        leadName: lead.fullName,
        channel,
        event: "AI Auto-Response Failed",
        detail: `Error: ${deliveryError}\n\n${savedContent}`.slice(0, 2000),
      });
      return;
    }

    // 6. Update lead status/pipeline stage (never downgrade a booked meeting)
    const VALID_STATUSES = ["replied", "meeting_booked", "closed"] as const;
    const nextStatus = (VALID_STATUSES as readonly string[]).includes(parsed.status)
      ? (parsed.status as (typeof VALID_STATUSES)[number])
      : "replied";
    const leadDoc = await Lead.findById(lead._id);
    if (leadDoc) {
      if (!(leadDoc.status === "meeting_booked" && nextStatus === "replied")) {
        leadDoc.status = nextStatus;
        leadDoc.pipelineStage = nextStatus === "closed" ? "closed" : "replied";
        await leadDoc.save();
      }
    }

    // 7. Save agent message to Conversation history
    let convo = await Conversation.findOne({ leadId: lead._id, channel });
    if (!convo) {
      convo = await Conversation.create({
        leadId: lead._id,
        agentId,
        channel,
        messages: [],
      });
    }
    convo.messages.push({
      role: "agent",
      content: savedContent,
      timestamp: new Date(),
    });
    await convo.save();

    // Emit event for new agent message
    eventEmitter.emit("message", { leadId: lead._id.toString() });

    if (parsed.fields) {
      await applyAiFieldValues(agentId, lead._id, parsed.fields, `${channel} reply`).catch((e) => console.error("[Auto Agent Reply] field update failed:", e));
    }

    // 8. Log activity
    await Activity.create({
      agentId,
      leadId: lead._id,
      leadName: lead.fullName,
      channel,
      event: `AI Auto-Response (${nextStatus})`,
      detail: savedContent.slice(0, 2000),
    });

  } catch (err) {
    console.error("Auto agent reply failed:", err);
  } finally {
    eventEmitter.emit("typing", { leadId: lead._id.toString(), role: "agent", isTyping: false });
    // Clear composing status on WhatsApp
    if (channel === "whatsapp") {
      try {
        const settingsRows = await Setting.find({
          agentId,
          key: { $in: ["waProvider", "waApiKey", "waSessionId"] }
        }).lean();
        const m: Record<string, string> = {};
        settingsRows.forEach((r) => { m[r.key] = r.value; });
        const provider = m.waProvider || "WireWeb";
        if (provider === "WireWeb" && m.waApiKey && m.waSessionId) {
          let phone = lead.phone ? lead.phone.replace(/\D/g, "") : "";
          if (phone && phone.length === 10) phone = "91" + phone;
          const targetNumber = phone || lead.whatsappLid;
          if (targetNumber) {
            const { sendWhatsAppPresence } = await import("@/modules/messaging/application/whatsapp.service");
            await sendWhatsAppPresence(
              { provider, apiKey: m.waApiKey, sessionId: m.waSessionId },
              targetNumber,
              "paused"
            );
          }
        }
      } catch (err) {
        console.error("Error clearing WhatsApp composing status:", err);
      }
    }
  }
}

export interface AgentReplyDraft {
  status: string;
  subject?: string;
  body: string;
  /** the lead's message shows real interest (wants a call/demo/price/details to buy) */
  interested?: boolean;
  interestReason?: string;
  fields?: Record<string, unknown>;
}

/**
 * Write (don't send) the AI's reply to a lead's message. Used by the live
 * auto-reply below and by practice mode, so practice answers exactly like the real thing.
 */
export async function writeAgentReply(
  lead: any,
  agentId: string,
  clientMessageContent: string,
  channel: string,
  opts: { practiceTurns?: { role: "agent" | "lead"; text: string }[] } = {},
): Promise<AgentReplyDraft> {
    // 2. Everything the AI should know: this workspace's playbook, the
    //    knowledge-base passages relevant to the question, and the lead's fields/groups.
    const calendlyLink = ((await Setting.findOne({ agentId, key: "calendlyLink" }).lean())?.value || "").trim();
    const [playbook, knowledge, leadCtx, fieldDefs] = await Promise.all([
      getPlaybook(agentId),
      findKnowledge(agentId, `${clientMessageContent} ${lead.company || ""}`, 2500).catch(() => ""),
      leadAiContext(agentId, lead).catch(() => ({ facts: "", groupGuidance: "", groupNames: [] })),
      getFieldDefs(agentId).catch(() => []),
    ]);
    const fillHelp = aiFillInstructions(fieldDefs);

    // Everything with this lead on every channel (calls, WhatsApp, email, SMS, notes),
    // not just this channel - the incoming message itself is quoted separately below.
    // A practice run isn't saved, so its messages are added here instead.
    const practice = opts.practiceTurns ?? null;
    const history = await getLeadHistory(lead._id, { maxChars: 4000, skipLatestLeadMessage: !practice }).catch(() => null);
    let previousContext = history?.hasHistory ? `${historyPromptBlock(history, "Previous Conversation Context (all channels, oldest first)")}\n` : "";
    if (practice?.length) {
      previousContext += `Latest messages on ${channel} (oldest first):\n${practice.map((t) => `${t.role === "agent" ? "Us" : "Lead"}: ${t.text}`).join("\n")}\n\n`;
    }

    const bookingRule = calendlyLink
      ? `   - CRITICAL RULE FOR CALENDAR LINK: ANY TIME you include the calendar link (${calendlyLink}), you MUST precede it with a variation of this exact text: "If you are interested or need more details, you can schedule a meeting here: " followed by the link. The calendar link MUST be the very last thing in your message. Do NOT add any follow-up questions or text after the calendar link.
   - CRITICAL RULE ON REPETITION: Read the "Previous Conversation Context" (it covers calls and every channel). If we already provided the calendar link or already asked "Would you be open to a chat?", do NOT loop and ask it again if they just reply "ok". Only send the calendar link again if they explicitly ask for it.`
      : `   - We have NO booking link. Never invent one. When they want to meet, ask which day and time suits them and say our team will confirm.
   - CRITICAL RULE ON REPETITION: if we already asked for a time, don't ask again when they just reply "ok".`;

    // 3. Build prompt with relevance classification instructions
    const prompt = `You are an expert sales representative for ${playbook.brandName}. A lead has just replied to your outreach via ${channel}.

WHO WE ARE:
${businessBrief(playbook)}
${knowledge ? `\nREFERENCE (our product docs / FAQs - answer questions ONLY from this and the section above; if the answer isn't here, say our team will confirm):\n${knowledge}\n` : "\nIf they ask something not covered above (price, a feature, a guarantee), don't guess - say our team will confirm.\n"}
Lead Details:
- Name: ${lead.fullName}
- Company: ${lead.company || "N/A"}
${leadCtx.facts}
${leadCtx.groupGuidance ? `\nHOW TO APPROACH THIS LEAD:\n${leadCtx.groupGuidance}\n` : ""}
${previousContext}Lead's new incoming message:
"${clientMessageContent}"

Instructions:
1. Analyze the entire conversation context and the intent of the incoming message:
   - What did we offer in our previous message, and what is the lead replying with?
   - If the message is asking for more information, details, or docs:
     Set "status" to "replied". Provide a detailed and helpful answer specifically addressing their question.${playbook.docLink ? ` If useful, include our details link: ${playbook.docLink}.` : ""} If this is an ongoing conversation (you and the lead have exchanged 2 or more messages), move towards our goal (${playbook.callGoal || "a short call"}). If this is the very first reply, don't push for it yet.
   - If the message explicitly agrees to a chat, call, demo or meeting, or shows clear interest:
     Set "status" to "replied" and move them to our goal: ${playbook.callGoal || "a short call with our team"}.
   - If they are generally positive but just saying things like "ok", "thanks", or "sounds good":
     Set "status" to "replied". Acknowledge their response naturally.
${bookingRule}
   - If the message is explicitly negative, not interested, requesting to unsubscribe, or rejecting:
     Set "status" to "closed". Write a very polite, warm, and memorable closing message (1-2 sentences) leaving the door open for the future. Do NOT explicitly tell them "we will stop contacting you", "we are closing communication", or anything robotic. Just wish them well and let them know we are here if they ever need us.
   - If the message is gibberish, random numbers, spam, or completely out of context (e.g. "234567890" or "dfgdfgd"):
     Set "status" to "closed". Write a polite 1-sentence response asking if they meant to reply or if they want to clarify, without blindly inviting them to book a calendar slot.
${fillHelp ? `\n2. ${fillHelp}\n   Put them in a "fields" object (omit the object if the lead revealed nothing).\n` : ""}
3. Interest check (for the business owner, not shown to the lead):
   - Set "interested" to true ONLY if the lead's latest message shows real buying interest: agrees to a call/demo/meeting, asks for price, a quote, a visit or how to buy/start, or clearly says they're interested. A plain "ok", "thanks", "hi" or a question asked out of curiosity is false.
   - "interest_reason": a short English phrase of why (e.g. "Asked for the price", "Agreed to a demo"), or "".

4. Output format:
   - You MUST return ONLY a valid JSON object.
   - For email channels, the JSON must contain "status", "subject", and "body".
   - For other channels (whatsapp, sms, call), the JSON must contain "status" and "body" (no subject).
   - FORMATTING: Ensure the "body" uses line breaks (\\n\\n) to separate sentences or ideas. Do NOT output a single massive block of text. Put URLs on their own lines.

Return ONLY valid JSON format:
${channel === "email" ? '{"status": "replied" | "closed", "subject": "...", "body": "..."' : '{"status": "replied" | "closed", "body": "..."'}, "interested": false, "interest_reason": ""${fillHelp ? ', "fields": {...}' : ""}}`;

    // 4. Query the workspace's own LLM (provider + key from its settings)
    const raw = await callGroq(agentId, prompt, { json: true, temperature: 0.3, maxTokens: 500 });
    const jsonStart = raw.indexOf("{");
    const jsonEnd = raw.lastIndexOf("}");
    const parsed = JSON.parse(jsonStart !== -1 && jsonEnd > jsonStart ? raw.slice(jsonStart, jsonEnd + 1) : raw);
    if (parsed.body) {
      parsed.body = parsed.body.replace(/\\n/g, "\n");
    }

    if (!parsed.body || typeof parsed.body !== "string") throw new Error("LLM returned no reply body");
    parsed.interested = parsed.interested === true || parsed.interested === "true";
    parsed.interestReason = typeof parsed.interest_reason === "string" ? parsed.interest_reason : "";
    return parsed as AgentReplyDraft;
}
