import { Lead, ILead } from "@/infrastructure/db/models/Lead";
import { Agent } from "@/infrastructure/db/models/Agent";
import { Activity } from "@/infrastructure/db/models/Activity";
import { Conversation } from "@/infrastructure/db/models/Conversation";
import { Sequence } from "@/infrastructure/db/models/Sequence";
import { getEmailConfig, sendEmail } from "@/infrastructure/providers/email.provider";
import { getWhatsAppConfig, getAppBaseUrl } from "@/modules/settings/application/settings.service";
import { sendWhatsAppMessage } from "@/modules/messaging/application/whatsapp.service";
import { sendSms } from "@/modules/messaging/application/sms.service";
import { SMS_COMING_SOON } from "@/shared/lib/constants/coming-soon";
import { placeAiCall, waitForCallSlot, waitForCallInfraOrSettle } from "@/modules/calls/application/call.service";
import { generateOutreachEmail, generateWhatsAppMessage } from "@/modules/ai/application/ai.service";
import { leadAiContext } from "@/modules/settings/application/playbook.service";
import { getLeadHistory, historyPromptBlock } from "@/modules/leads/application/lead-history.service";
import { eventEmitter } from "@/shared/events/event-bus";

export type OutreachChannel = "email" | "whatsapp" | "sms" | "call";

export interface ChannelResult {
  channel: OutreachChannel;
  sent: boolean;
  error?: string;
}

export interface OutreachResult {
  sent: boolean;
  /** true when nothing was attempted (already sending / recently contacted) */
  skipped: boolean;
  /** primary channel (first attempted); see channelResults for the full picture */
  channel: OutreachChannel | null;
  channelResults?: ChannelResult[];
  subject?: string;
  body?: string;
  error?: string;
}

export interface OutreachOptions {
  senderName?: string;
  /** bypass the recently-contacted guard (manual single-lead sends) */
  force?: boolean;
  /** allow sending while the agent is in Draft (manual "Run" from Leads page) */
  ignoreAgentStatus?: boolean;
  baseUrl?: string;
  /** Prefer / force a single channel (e.g. bulk send from WhatsApp or Email inbox). */
  channel?: OutreachChannel;
}

/** Minimum gap before the same lead can be contacted again by automation. */
const RECONTACT_COOLDOWN_MS = 24 * 60 * 60 * 1000;
/** A lead stuck in "sending" longer than this is considered crashed and reclaimable. */
const SENDING_STALE_MS = 10 * 60 * 1000;

const SEND_RETRIES = 3;
const RETRY_DELAYS_MS = [1000, 3000];

async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < SEND_RETRIES; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      // Permanent errors: bad credentials/config - retrying won't help.
      if (/auth|credential|not configured|invalid|unauthorized|forbidden/i.test(msg)) throw err;
      if (attempt < SEND_RETRIES - 1) {
        await new Promise((r) => setTimeout(r, RETRY_DELAYS_MS[attempt] ?? 3000));
      }
    }
  }
  throw lastErr;
}

function leadInfo(lead: ILead, senderName?: string) {
  return {
    fullName: lead.fullName || `${lead.firstName} ${lead.lastName}`,
    firstName: lead.firstName,
    lastName: lead.lastName,
    jobTitle: lead.jobTitle,
    company: lead.company,
    source: lead.source,
    location: lead.location,
    website: lead.website,
    notes: lead.notes?.map(n => n.text) || [],
    senderName,
  };
}

/** Everything the outreach writers need about a lead: facts, custom fields, group guidance, history. */
async function outreachInfo(lead: ILead, agentId: string, senderName?: string) {
  // Extra context only sharpens the message - never let it block a claimed send.
  const [extra, history] = await Promise.all([
    leadAiContext(agentId, lead).catch(() => ({ facts: "", groupGuidance: "" })),
    getLeadHistory(lead._id, { maxChars: 3000 }).catch(() => null),
  ]);
  return {
    ...leadInfo(lead, senderName),
    facts: extra.facts,
    groupGuidance: extra.groupGuidance,
    history: history ? historyPromptBlock(history) : "",
  };
}

/** Write (don't send) the first outreach message for a channel - exactly what a real send would use. */
export async function draftOutreachMessage(lead: ILead, channel: "email" | "whatsapp" | "sms"): Promise<{ subject?: string; body: string }> {
  const agentId = String(lead.agentId);
  // Real runs sign with the workspace name (campaign senderName) - do the same here.
  const agent = await Agent.findById(agentId).select("name").lean();
  const info = await outreachInfo(lead, agentId, agent?.name);
  if (channel === "email") {
    const cfg = await getEmailConfig(agentId);
    return generateOutreachEmail(agentId, { ...info, senderName: cfg?.fromName || agent?.name || "our team" });
  }
  // SMS reuses the short-form WhatsApp writer, as the live send does.
  return { body: await generateWhatsAppMessage(agentId, info) };
}

async function markFailed(leadId: string, error: string) {
  await Lead.findByIdAndUpdate(leadId, {
    outreachStatus: "failed",
    lastOutreachError: error.slice(0, 500),
    $inc: { outreachAttempts: 1 },
  });
}

/**
 * `reachedNow` is false when the only thing "sent" was a dial: the call isn't a
 * contact until someone answers (finalizeCall moves the stage then).
 */
async function markSent(leadId: string, reachedNow = true) {
  await Lead.findByIdAndUpdate(leadId, {
    status: "in_outreach",
    ...(reachedNow ? { pipelineStage: "contacted" } : {}),
    outreachStatus: "sent",
    lastOutreachError: null,
    lastContactedAt: new Date(),
    $inc: { outreachAttempts: 1 },
  });
}

async function logOutreach(
  lead: ILead,
  agentId: string,
  channel: OutreachChannel,
  sent: boolean,
  content: string,
  error?: string
) {
  try {
    await Activity.create({
      agentId,
      leadId: lead._id,
      leadName: lead.fullName || `${lead.firstName} ${lead.lastName}`,
      channel,
      event: sent
        ? (channel === "email" ? "AI Email Sent" : channel === "whatsapp" ? "AI WhatsApp Sent" : "AI SMS Sent")
        : (channel === "email" ? "AI Email Failed" : channel === "whatsapp" ? "AI WhatsApp Failed" : "AI SMS Failed"),
      detail: (error ? `Error: ${error}\n\n${content}` : content).slice(0, 2000),
    });
    // Only record messages that were actually delivered in the conversation thread.
    if (sent) {
      let convo = await Conversation.findOne({ leadId: lead._id, channel });
      if (!convo) convo = await Conversation.create({ leadId: lead._id, agentId, channel, messages: [] });
      convo.messages.push({ role: "agent", content, timestamp: new Date() });
      await convo.save();
      eventEmitter.emit("message", { leadId: String(lead._id) });
    }
  } catch { /* logging must never break the send flow */ }
}

function buildResponseButtonsHtml(baseUrl: string, leadId: string): string {
  const interestedUrl = `${baseUrl}/api/leads/${leadId}/response?action=interested`;
  const notInterestedUrl = `${baseUrl}/api/leads/${leadId}/response?action=not_interested`;
  return `
<br><br>
<div style="margin-top: 20px; padding-top: 20px; border-top: 1px solid #eaeaea; font-family: sans-serif;">
  <p style="font-size: 13px; color: #666;">Are you open to a quick chat?</p>
  <div style="display: flex; gap: 12px; margin-top: 12px;">
    <a href="${interestedUrl}" style="display: inline-block; padding: 10px 18px; background-color: #df2a2a; color: #ffffff; text-decoration: none; border-radius: 6px; font-size: 14px; font-weight: 500;">Yes, I'm interested</a>
    <a href="${notInterestedUrl}" style="display: inline-block; padding: 10px 18px; background-color: #f1f5f9; color: #475569; text-decoration: none; border-radius: 6px; font-size: 14px; font-weight: 500; border: 1px solid #cbd5e1;">Not right now</a>
  </div>
</div>`;
}

/**
 * Which channels to use for the first touch:
 * - If the lead is attached to a sequence (its own, or the agent's), use exactly
 *   the channels of the earliest step(s) - steps sharing the same
 *   dayOffset+sendTime fire together. Never substitute a different channel: a
 *   call-only sequence must not send WhatsApp. If the lead lacks the contact
 *   detail a step needs, the result says so.
 * - Without a sequence: email preferred, then WhatsApp, then SMS.
 */
async function channelsForLead(lead: ILead): Promise<{ channels: OutreachChannel[]; error?: string }> {
  const canEmail = !!lead.email;
  const canWhatsApp = !!(lead.phone || lead.whatsappLid);
  const canPhone = !!lead.phone;
  const usable = (c: OutreachChannel) =>
    c === "email" ? canEmail : c === "whatsapp" ? canWhatsApp : canPhone;

  // Lead's own sequence, else the agent's active one - the most recently updated,
  // which is the one the Sequence page shows and edits.
  const seq = lead.sequenceId
    ? await Sequence.findById(lead.sequenceId).lean()
    : await Sequence.findOne({ agentId: lead.agentId }).sort({ updatedAt: -1 }).lean();

  // SMS steps are skipped while SMS is "coming soon".
  const liveSteps = (seq?.steps ?? []).filter((s) => !(SMS_COMING_SOON && s.channel === "sms"));
  if (liveSteps.length) {
    const sorted = [...liveSteps].sort(
      (a, b) => a.dayOffset - b.dayOffset || a.sendTime.localeCompare(b.sendTime)
    );
    const first = sorted[0];
    const wanted = [...new Set(
      sorted
        .filter((s) => s.dayOffset === first.dayOffset && s.sendTime === first.sendTime)
        .map((s) => s.channel as OutreachChannel)
    )];
    const channels = wanted.filter(usable);
    if (channels.length > 0) return { channels };
    const needs = wanted.map((c) => (c === "email" ? "an email address" : c === "whatsapp" ? "a WhatsApp number" : "a phone number"));
    return { channels: [], error: `Sequence step needs ${[...new Set(needs)].join(" or ")}, which this lead doesn't have.` };
  }

  if (canEmail) return { channels: ["email"] };
  if (canWhatsApp) return { channels: ["whatsapp"] };
  if (canPhone && !SMS_COMING_SOON) return { channels: ["sms"] };
  return { channels: [], error: "Lead has no email or phone number." };
}

/** True when the first outreach touch for any of these leads is an AI call. */
export async function leadsNeedCalls(leadIds: unknown[]): Promise<boolean> {
  if (!leadIds.length) return false;
  const leads = await Lead.find({ _id: { $in: leadIds }, phone: { $nin: [null, ""] } }).limit(50);
  for (const lead of leads) {
    const { channels } = await channelsForLead(lead);
    if (channels.includes("call")) return true;
  }
  return false;
}

/**
 * Send one AI outreach message to a lead. Channel choice is sequence-aware
 * (see channelsForLead) - a sequence with email + WhatsApp at the same time
 * sends on both channels.
 *
 * Guarantees:
 * - A lead is atomically claimed ("sending") so concurrent calls can't double-send.
 * - Lead status/pipeline only advance when at least one message was delivered.
 * - On failure the lead is marked outreachStatus="failed" with the reason, and
 *   remains eligible for retry.
 */
export async function sendOutreachToLead(leadId: string, opts: OutreachOptions = {}): Promise<OutreachResult> {
  const lead = await Lead.findById(leadId);
  if (!lead) return { sent: false, skipped: false, channel: null, error: "Lead not found" };

  const agentId = String(lead.agentId);
  const agent = await Agent.findById(agentId).lean();
  if (!agent) return { sent: false, skipped: false, channel: null, error: "Agent not found" };
  if (agent.status === "inactive" && !opts.ignoreAgentStatus) {
    return { sent: false, skipped: false, channel: null, error: "Agent is unpublished. Please publish the agent first." };
  }

  // Recently-contacted guard (automation only; manual sends pass force=true).
  if (!opts.force && lead.lastContactedAt && Date.now() - lead.lastContactedAt.getTime() < RECONTACT_COOLDOWN_MS) {
    return { sent: false, skipped: true, channel: null, error: "Contacted within the last 24h - skipped." };
  }

  // Atomic claim: refuse if another worker is currently sending this lead.
  const staleBefore = new Date(Date.now() - SENDING_STALE_MS);
  const claimed = await Lead.findOneAndUpdate(
    {
      _id: leadId,
      $or: [
        { outreachStatus: { $ne: "sending" } },
        { updatedAt: { $lt: staleBefore } },
      ],
    },
    { outreachStatus: "sending" },
    { new: true }
  );
  if (!claimed) {
    return { sent: false, skipped: true, channel: null, error: "Outreach already in progress for this lead." };
  }

  const info = await outreachInfo(lead, agentId, opts.senderName);
  let { channels, error: channelError } = await channelsForLead(lead);

  // Inbox bulk send: stick to the channel the user is looking at (WhatsApp / Email / SMS).
  if (opts.channel && opts.channel !== "call") {
    const want = opts.channel;
    const hasContact =
      want === "email" ? !!lead.email :
      want === "whatsapp" || want === "sms" ? !!(lead.phone || (lead as any).whatsappLid) :
      false;
    if (!hasContact) {
      const need = want === "email" ? "email address" : "phone number";
      await markFailed(leadId, `Lead has no ${need} for ${want}.`);
      return { sent: false, skipped: false, channel: want, error: `Lead has no ${need} for ${want}.` };
    }
    channels = [want];
    channelError = undefined;
  }

  if (channels.length === 0) {
    const error = channelError ?? "Lead has no email or phone number.";
    await markFailed(leadId, error);
    return { sent: false, skipped: false, channel: null, error };
  }

  const channelResults: ChannelResult[] = [];
  let subject: string | undefined;
  let firstBody: string | undefined;

  for (const channel of channels) {
    try {
      if (channel === "email") {
        const cfg = await getEmailConfig(agentId);
        if (!cfg) {
          channelResults.push({ channel, sent: false, error: "Email not configured - add SMTP/API settings in Settings." });
          continue;
        }

        const generated = await generateOutreachEmail(agentId, {
          ...info,
          senderName: opts.senderName || cfg.fromName || "our team",
        });
        subject = generated.subject;
        firstBody = firstBody ?? generated.body;

        const baseUrl = opts.baseUrl || getAppBaseUrl();
        const content = `Subject: ${generated.subject}\n\n${generated.body}`;

        try {
          await withRetry(() => sendEmail(cfg, lead.email, generated.subject, generated.body, buildResponseButtonsHtml(baseUrl, leadId)));
          channelResults.push({ channel, sent: true });
          await logOutreach(lead, agentId, "email", true, content);
        } catch (err) {
          const error = err instanceof Error ? err.message : String(err);
          channelResults.push({ channel, sent: false, error });
          await logOutreach(lead, agentId, "email", false, content, error);
        }
      } else if (channel === "whatsapp") {
        const waCfg = await getWhatsAppConfig(agentId);
        if (!waCfg) {
          channelResults.push({ channel, sent: false, error: "WhatsApp not configured - add API key and Session ID in Settings." });
          continue;
        }

        const message = await generateWhatsAppMessage(agentId, info);
        firstBody = firstBody ?? message;
        const target = lead.phone || lead.whatsappLid!;

        try {
          await withRetry(() => sendWhatsAppMessage(waCfg, target, message));
          channelResults.push({ channel, sent: true });
          await logOutreach(lead, agentId, "whatsapp", true, message);
        } catch (err) {
          const error = err instanceof Error ? err.message : String(err);
          channelResults.push({ channel, sent: false, error });
          await logOutreach(lead, agentId, "whatsapp", false, message, error);
        }
      } else if (channel === "call") {
        // Respect "Max Simultaneous Calls" - a campaign dials in batches, not all at once.
        // A manual single-lead start (force) dials right away.
        const slotError = opts.force ? null : await waitForCallSlot(agentId);
        if (slotError) {
          channelResults.push({ channel, sent: false, error: slotError });
          continue;
        }
        const result = await placeAiCall({ agentId, lead, countAttempt: false, automated: !opts.force });
        // placeAiCall logs its own activity, lead history and call record.
        if (result.ok && !opts.force && result.call?._id) {
          // A broken AI side (ElevenLabs/bridge) shows up within seconds - report it so the batch stops.
          const infraError = await waitForCallInfraOrSettle(String(result.call._id));
          if (infraError) {
            channelResults.push({ channel, sent: false, error: infraError });
            continue;
          }
        }
        channelResults.push(result.ok ? { channel, sent: true } : { channel, sent: false, error: result.error });
      } else if (channel === "sms") {
        const target = lead.phone;
        if (!target) {
          channelResults.push({ channel, sent: false, error: "Lead has no phone number for SMS." });
          continue;
        }
        const message = await generateWhatsAppMessage(agentId, info); // Reuse short-form generator for SMS
        firstBody = firstBody ?? message;

        try {
          await withRetry(() => sendSms(agentId, target, message));
          channelResults.push({ channel, sent: true });
          await logOutreach(lead, agentId, "sms", true, message);
        } catch (err) {
          const error = err instanceof Error ? err.message : String(err);
          channelResults.push({ channel, sent: false, error });
          await logOutreach(lead, agentId, "sms", false, message, error);
        }
      }
    } catch (err) {
      // AI generation (or other pre-send step) failed for this channel.
      const error = err instanceof Error ? err.message : String(err);
      channelResults.push({ channel, sent: false, error: `AI generation failed: ${error}` });
    }
  }

  const anySent = channelResults.some((r) => r.sent);
  const failures = channelResults.filter((r) => !r.sent);
  const errorSummary = failures.length
    ? failures.map((f) => `${f.channel}: ${f.error}`).join(" | ")
    : undefined;

  if (anySent) {
    await markSent(leadId, channelResults.some((r) => r.sent && r.channel !== "call"));
    if (errorSummary) {
      // partial success - record which channel failed without blocking the lead
      await Lead.findByIdAndUpdate(leadId, { lastOutreachError: `Partial: ${errorSummary}`.slice(0, 500) });
    }
  } else {
    await markFailed(leadId, errorSummary ?? "Unknown error");
  }

  return {
    sent: anySent,
    skipped: false,
    channel: channels[0],
    channelResults,
    subject,
    body: firstBody,
    error: anySent ? undefined : errorSummary,
  };
}
