import crypto from "crypto";
import { Types } from "mongoose";
import { Call, ICall, CallStatus, ACTIVE_CALL_STATUSES } from "@/infrastructure/db/models/Call";
import { Lead, ILead } from "@/infrastructure/db/models/Lead";
import { Activity } from "@/infrastructure/db/models/Activity";
import { Agent } from "@/infrastructure/db/models/Agent";
import { Conversation } from "@/infrastructure/db/models/Conversation";
import { Usage } from "@/infrastructure/db/models/Usage";
import { eventEmitter } from "@/shared/events/event-bus";
import { checkUsageLimit, consumeCredits, hasCreditsFor } from "@/shared/lib/usage-check";
import { creditsForWithRates, getPricingConfig } from "@/modules/billing/application/pricing-config.service";
import { callMinutesFromSeconds, creditsFor } from "@/shared/lib/credits";
import { currentMonth } from "@/shared/lib/utils/date";
import { makePlivoCall, normalizeDialableNumber, hangupPlivoCall, cancelPlivoRequest } from "@/infrastructure/providers/plivo.provider";
import { getVoiceConfig, VoiceConfig, getSettingsMap, getWhatsAppConfig } from "@/modules/settings/application/settings.service";
import { sendWhatsAppMessage, sendWhatsAppTemplate } from "@/modules/messaging/application/whatsapp.service";
import { whatsappNeedsTemplateForLead } from "@/modules/messaging/application/whatsapp-session";
import { getEmailConfig, sendEmail } from "@/infrastructure/providers/email.provider";
import { analyzeCallTranscript, generateCallFollowUpWhatsApp } from "@/modules/ai/application/ai.service";
import { buildCallInstructions } from "@/modules/calls/application/call-prompt";
import { applyAiFieldValues } from "@/modules/settings/application/playbook.service";
import { getLeadHistory } from "@/modules/leads/application/lead-history.service";
import {
  notifyOwnerOfInterest,
  notifyOwnerOfMissedCall,
  notifyOwnerOfNotInterested,
} from "@/modules/messaging/application/owner-alert.service";

const WA_SENDING_LOCK_PREFIX = "__sending__:";
const WA_SENDING_LOCK_TTL_MS = 60_000;

function isFreshWhatsAppSendLock(error?: string | null): boolean {
  if (!error || !error.startsWith(WA_SENDING_LOCK_PREFIX)) return false;
  const started = Number(error.slice(WA_SENDING_LOCK_PREFIX.length));
  if (!Number.isFinite(started)) return true;
  return Date.now() - started < WA_SENDING_LOCK_TTL_MS;
}

/** Providers whose lead calls run through Plivo + the ElevenLabs bridge. */
const PLIVO_PROVIDERS = ["Plivo", "ElevenLabs Conversational AI"];
const RING_TIMEOUT_SEC = 45;
/** Calling-hours are evaluated in this zone (the product dials Indian numbers by default). */
const CALL_TIMEZONE = process.env.CALL_TIMEZONE || "Asia/Kolkata";

export interface PlaceCallResult {
  ok: boolean;
  status: number;
  error?: string;
  call?: ICall;
}

/**
 * Public base URL Plivo can reach for answer/hangup callbacks and the media
 * WebSocket. Returns null when only a localhost address is known.
 */
export function getPublicAppUrl(req?: Request): string | null {
  const isLocal = (u: string) => /localhost|127\.0\.0\.1|0\.0\.0\.0/.test(u);
  const explicit = process.env.PUBLIC_APP_URL || process.env.NGROK_URL;
  if (explicit) return explicit.replace(/\/$/, "");
  if (req) {
    const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || "";
    const proto = req.headers.get("x-forwarded-proto") || "https";
    if (host && !isLocal(host)) return `${proto}://${host}`;
  }
  const appUrl = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/$/, "");
  if (appUrl && !isLocal(appUrl)) return appUrl;
  return null;
}

/** True when the custom server (server.js) with the /ws/plivo bridge is serving this app. */
export function isBridgeRunning(): boolean {
  return process.env.TELEPHONY_BRIDGE_ACTIVE === "1";
}

function emitLeadUpdate(leadId?: Types.ObjectId | string | null) {
  if (leadId) eventEmitter.emit("message", { leadId: String(leadId) });
}

function hourIn(timeZone: string): number {
  const h = new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone }).format(new Date());
  return parseInt(h, 10) % 24;
}

function outsideCallWindow(cfg: VoiceConfig): string | null {
  const { windowStartHour: start, windowEndHour: end } = cfg;
  if (start === null || end === null || start === end) return null;
  const h = hourIn(CALL_TIMEZONE);
  const allowed = start < end ? h >= start && h < end : h >= start || h < end;
  return allowed ? null : `Outside calling hours (${start}:00-${end}:00 ${CALL_TIMEZONE}). Change them in Settings → Voice Calls.`;
}

/** Hours automated runs may call when no calling hours are set (e.g. "10-19"). */
function defaultAutomatedWindow(): { start: number; end: number } {
  const m = /^(\d{1,2})-(\d{1,2})$/.exec((process.env.CALL_DEFAULT_WINDOW || "10-19").trim());
  const start = m ? Number(m[1]) : 10;
  const end = m ? Number(m[2]) : 19;
  return start >= 0 && start <= 23 && end >= 0 && end <= 24 ? { start, end } : { start: 10, end: 19 };
}

/**
 * Calling-hours rule for automated runs (schedules, campaigns): the workspace's own
 * hours, or a safe default when none are set - automation never dials at 3 am.
 */
export function automatedCallWindowError(cfg: VoiceConfig): string | null {
  const { windowStartHour: start, windowEndHour: end } = cfg;
  if (start !== null && end !== null && start !== end) return outsideCallWindow(cfg);
  const d = defaultAutomatedWindow();
  const h = hourIn(CALL_TIMEZONE);
  const allowed = d.start < d.end ? h >= d.start && h < d.end : h >= d.start || h < d.end;
  return allowed
    ? null
    : `Outside calling hours (${d.start}:00-${d.end}:00 ${CALL_TIMEZONE}, the default because none are set). Automated calls wait for the next window. Set your own in Settings → Voice Calls.`;
}

/** Errors that mean "stop the whole batch" (our set-up, money, or time - not the lead's line). */
export function isBatchStopError(error?: string | null): boolean {
  if (!error) return false;
  if (isInfraCallFailure(error)) return true;
  return /outside calling hours|not enough credits|limit|not set up|isn't set up|not configured|aren't ready|caller phone|PUBLIC_APP_URL|Monthly AI call|plivo|override for field/i.test(error);
}

/**
 * After a dial: watch ~12 s for a fast ElevenLabs/bridge failure (or the call ending).
 * Returns the infra error, or null when the call looks healthy.
 */
export async function waitForCallInfraOrSettle(callId: string, stop: { current: boolean } = { current: false }): Promise<string | null> {
  for (let i = 0; i < 6 && !stop.current; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const call = await Call.findById(callId).select("status error").lean();
    if (!call) return null;
    if (isInfraCallFailure(call.error)) return call.error || "AI agent error";
    if (!(ACTIVE_CALL_STATUSES as readonly string[]).includes(call.status)) return null;
  }
  const late = await Call.findById(callId).select("error").lean();
  return isInfraCallFailure(late?.error) ? late?.error || "AI agent error" : null;
}

/** Release calls whose callbacks never arrived so they stop blocking new calls. */
async function expireStaleCalls(filter: Record<string, unknown>, maxDurationMin: number) {
  const cutoff = new Date(Date.now() - (maxDurationMin + 10) * 60 * 1000);
  await Call.updateMany(
    { ...filter, active: true, createdAt: { $lt: cutoff }, status: { $in: ACTIVE_CALL_STATUSES } },
    { $set: { status: "failed", active: false, error: "No status received from the telephony provider." } }
  );
  await Call.updateMany({ ...filter, active: true, createdAt: { $lt: cutoff } }, { $set: { active: false } });
}

function voiceConfigError(cfg: VoiceConfig): string | null {
  if (!PLIVO_PROVIDERS.includes(cfg.callProvider)) {
    return `AI calls run on Plivo. Switch Call Provider to "Plivo" in Settings → Voice Calls (current: ${cfg.callProvider}).`;
  }
  if (!cfg.plivoAuthId || !cfg.plivoAuthToken) return "Plivo Auth ID / Auth Token are not configured (Settings → Voice Calls).";
  if (cfg.voiceProvider === "Google Gemini") {
    if (!cfg.geminiApiKey) {
      return "Gemini API key is not configured (Settings → Voice Calls).";
    }
  } else {
    if (!cfg.elevenLabsAgentId || !cfg.elevenLabsApiKey) {
      return "ElevenLabs Agent ID / API key are not configured (Settings → Voice Calls) - the call would connect to silence.";
    }
  }
  return null;
}

/**
 * Dispatch an AI voice call (Plivo dials, the bridge connects the answered call
 * to the ElevenLabs agent). Used for lead calls and Settings test calls.
 */
export async function placeAiCall(opts: {
  agentId: string;
  lead?: ILead | null;
  toNumber?: string;
  isTest?: boolean;
  req?: Request;
  /** outreach counts the attempt itself (markSent) - avoid counting it twice */
  countAttempt?: boolean;
  /** schedule / campaign dial: default calling hours apply even when none are set */
  automated?: boolean;
}): Promise<PlaceCallResult> {
  const { agentId, lead, isTest = false, countAttempt = true, automated = false } = opts;
  const cfg = await getVoiceConfig(agentId);

  const configError = voiceConfigError(cfg);
  if (configError) return { ok: false, status: 400, error: configError };

  if (!isTest && lead?.doNotCall) {
    return { ok: false, status: 400, error: "This lead asked not to be called (Do not call)." };
  }

  const to = normalizeDialableNumber(opts.toNumber ?? lead?.phone);
  if (!to) return { ok: false, status: 400, error: `"${opts.toNumber ?? lead?.phone ?? ""}" is not a valid phone number. Use the full number with country code.` };

  // cfg.callerPhone already includes the platform number when this workspace may use it.
  const from = normalizeDialableNumber(cfg.callerPhone);
  if (!from) return { ok: false, status: 400, error: "Caller Phone Number (your Plivo number) is missing or invalid (Settings → Voice Calls)." };
  if (from === to) return { ok: false, status: 400, error: "The number being called is the same as your caller number." };

  const baseUrl = getPublicAppUrl(opts.req);
  if (!baseUrl) {
    return { ok: false, status: 400, error: "No public URL for Plivo callbacks. Set PUBLIC_APP_URL (e.g. your ngrok https URL) in .env." };
  }
  if (!isBridgeRunning()) {
    return { ok: false, status: 503, error: "The telephony bridge isn't running. Start the app with `npm run dev:ngrok` / `npm run dev:bridge` (or `npm run start:bridge` in production), not `next dev`." };
  }

  // Same AI voice check schedules run: a missing agent or a refused key stops the call
  // here, before the lead's phone rings and the call fails with nobody talking.
  {
    const { liveVoiceError } = await import("@/modules/calls/application/call-preflight");
    const voiceError = await liveVoiceError(cfg);
    if (voiceError) return { ok: false, status: 400, error: voiceError };
  }

  // Ensure the agent accepts per-call voice + pitch overrides (admin picks in Channels → Voice).
  if (cfg.voiceProvider !== "Google Gemini" && cfg.elevenLabsApiKey && cfg.elevenLabsAgentId) {
    const { allowVoiceOverride } = await import("@/modules/calls/application/elevenlabs.service");
    await allowVoiceOverride(cfg.elevenLabsApiKey, cfg.elevenLabsAgentId).catch(() => null);
  }

  if (!isTest) {
    const windowError = automated ? automatedCallWindowError(cfg) : outsideCallWindow(cfg);
    if (windowError) return { ok: false, status: 400, error: windowError };
    // Verify 1 billable minute upfront using live admin credit rate; deduct only once Plivo accepts the call.
    if (!(await hasCreditsFor(agentId, "callsMade", 1))) {
      const pricing = await getPricingConfig();
      const rate = pricing.creditRates.callMinute ?? 20;
      return { ok: false, status: 403, error: `Not enough credits for an AI call (need ${rate} credits / minute). Buy credits or upgrade your plan.` };
    }
  }

  if (lead) await expireStaleCalls({ leadId: lead._id }, cfg.maxDurationMin);
  await expireStaleCalls({ agentId, to }, cfg.maxDurationMin);
  // Duplicate leads often share a number - never ring the same phone twice at once.
  if (await Call.exists({ agentId, to, active: true })) {
    return { ok: false, status: 409, error: `+${to} is already on a call (possibly a duplicate lead with the same number).` };
  }

  // If building the instructions fails the bridge falls back to its own generic prompt.
  const instructions = await buildCallInstructions(agentId, cfg, lead, to).catch((err) => {
    console.error("[Call] could not build call instructions:", err);
    return null;
  });

  const token = crypto.randomBytes(24).toString("hex");
  let call: ICall;
  try {
    call = await Call.create({
      aiPrompt: instructions?.prompt,
      aiFirstMessage: instructions?.firstMessage,
      agentId,
      leadId: lead?._id ?? null,
      mode: "ai",
      isTest,
      provider: "plivo",
      to,
      from,
      status: "queued",
      active: true,
      token,
    });
  } catch (err: unknown) {
    if ((err as { code?: number }).code === 11000) {
      return { ok: false, status: 409, error: "A call to this lead is already in progress." };
    }
    throw err;
  }

  const q = `callId=${call._id}&token=${token}`;
  const result = await makePlivoCall({
    to,
    from,
    authId: cfg.plivoAuthId,
    authToken: cfg.plivoAuthToken,
    answerUrl: `${baseUrl}/api/calls/plivo-xml?${q}`,
    hangupUrl: `${baseUrl}/api/calls/plivo-status?${q}&event=hangup`,
    ringUrl: `${baseUrl}/api/calls/plivo-status?${q}&event=ring`,
    timeLimitSec: (isTest ? Math.min(cfg.maxDurationMin, 2) : cfg.maxDurationMin) * 60,
    ringTimeoutSec: RING_TIMEOUT_SEC,
    hangupOnMachine: cfg.hangupOnVoicemail,
  }).catch((err: unknown) => ({
    success: false as const,
    message: err instanceof Error ? err.message : String(err),
    requestUuid: undefined,
  }));

  if (!result.success) {
    const tagged = /^plivo/i.test(result.message) ? result.message : `Plivo: ${result.message}`;
    await Call.updateOne({ _id: call._id }, { $set: { status: "failed", active: false, error: tagged, finalizedAt: new Date() } });
    if (lead) {
      await Activity.create({
        agentId, leadId: lead._id, leadName: lead.fullName || "Lead", channel: "call",
        event: "AI Call Failed", detail: `Plivo rejected the call to ${to}: ${result.message}`,
      });
      emitLeadUpdate(lead._id);
    }
    return { ok: false, status: 502, error: tagged };
  }

  if (!isTest) {
    await checkUsageLimit(agentId, "callsMade", 1);
  }

  await Call.updateOne({ _id: call._id }, { $set: { requestUuid: result.requestUuid } });

  if (lead) {
    // Dialling is not "contacted": the stage moves only once someone answers (finalizeCall).
    const set: Record<string, unknown> = { lastContactedAt: new Date(), outreachStatus: "sent" };
    if (lead.status === "new") set.status = "in_outreach";
    await Lead.updateOne({ _id: lead._id }, {
      $set: set,
      ...(countAttempt ? { $inc: { outreachAttempts: 1 } } : {}),
      $push: { history: { field: "call", from: "-", to: `AI call placed to +${to}`, by: "AI Voice Agent", at: new Date() } },
    });
    await Activity.create({
      agentId, leadId: lead._id, leadName: lead.fullName || "Lead", channel: "call",
      event: "AI Call Started", detail: `Dialing +${to} from +${from}`,
    });
    await Usage.findOneAndUpdate(
      { agentId, month: currentMonth() },
      { $inc: { callsMade: 1, callMinutes: 1 } },
      { upsert: true },
    );
    emitLeadUpdate(lead._id);
  }

  return { ok: true, status: 200, call: (await Call.findById(call._id))! };
}

/** After hangup: charge any minutes beyond the 1-minute reserve and record callMinutes. */
async function settleCallMinuteCredits(call: ICall) {
  if (call.isTest || !call.agentId) return;
  const sec = call.billDurationSec || call.durationSec || 0;
  const minutes = callMinutesFromSeconds(sec);
  if (minutes <= 1) return;
  const extraMin = minutes - 1;
  const agentId = String(call.agentId);
  const pricing = await getPricingConfig();
  const ok = await consumeCredits(agentId, creditsForWithRates("callsMade", extraMin, pricing.creditRates), "callsMade");
  if (!ok) {
    console.warn(`[Call] insufficient credits to settle ${extraMin} extra min for call ${call._id}`);
  }
  await Usage.findOneAndUpdate(
    { agentId, month: currentMonth() },
    { $inc: { callMinutes: extraMin } },
    { upsert: true },
  );
}

/** Why this agent can't place AI calls right now, or null when it can (publish preflight). */
export async function getVoiceSetupError(agentId: string): Promise<string | null> {
  return voiceConfigError(await getVoiceConfig(agentId));
}

const SLOT_POLL_MS = 5000;

/**
 * Block until fewer than the agent's "Max Simultaneous Calls" are live, so a
 * campaign dials leads one batch at a time instead of all at once.
 * Returns an error message if no slot frees up in time.
 */
/** How many lead calls are live right now and how many may run at once. */
export async function callSlots(agentId: string): Promise<{ live: number; max: number }> {
  const cfg = await getVoiceConfig(agentId);
  await expireStaleCalls({ agentId }, cfg.maxDurationMin);
  const live = await Call.countDocuments({ agentId, active: true, isTest: { $ne: true } });
  return { live, max: cfg.maxConcurrentCalls };
}

export async function waitForCallSlot(agentId: string): Promise<string | null> {
  const cfg = await getVoiceConfig(agentId);
  const deadline = Date.now() + (cfg.maxDurationMin + 3) * 60 * 1000;
  for (;;) {
    await expireStaleCalls({ agentId }, cfg.maxDurationMin);
    const live = await Call.countDocuments({ agentId, active: true, isTest: { $ne: true } });
    if (live < cfg.maxConcurrentCalls) return null;
    if (Date.now() > deadline) return `Call queue timed out - ${live} call(s) still live.`;
    await new Promise((r) => setTimeout(r, SLOT_POLL_MS));
  }
}

/**
 * The user pressed "End call": hang up a connected call, or cancel one that's
 * still ringing. Plivo's hangup callback then closes the call out as usual.
 */
export async function endCallByUser(callId: string): Promise<{ ok: boolean; status: number; error?: string }> {
  const call = await Call.findById(callId);
  if (!call) return { ok: false, status: 404, error: "Call not found" };
  if (!call.active) return { ok: true, status: 200 }; // already over
  const cfg = await getVoiceConfig(String(call.agentId));
  if (!cfg.plivoAuthId || !cfg.plivoAuthToken) return { ok: false, status: 400, error: "Plivo credentials are not configured." };

  await Call.updateOne({ _id: call._id }, { $set: { endedByUser: true } });
  const ok = call.callUuid
    ? await hangupPlivoCall(cfg.plivoAuthId, cfg.plivoAuthToken, call.callUuid)
    : call.requestUuid
      ? await cancelPlivoRequest(cfg.plivoAuthId, cfg.plivoAuthToken, call.requestUuid)
      : false;
  if (!ok) return { ok: false, status: 502, error: "Plivo didn't accept the hangup - try again." };

  // Canceled while still queued/dialing (no CallUUID yet — Plivo doesn't always fire hangup_url for canceled Requests).
  if (!call.callUuid) {
    await Call.updateOne({ _id: call._id, active: true }, { $set: { status: "canceled", active: false, endedAt: new Date() } });
    await finalizeCall(String(call._id));
  }
  emitLeadUpdate(call.leadId);
  return { ok: true, status: 200 };
}

const withScheme = (url: string) => (/^https?:\/\//i.test(url) ? url : `https://${url}`);

export type CallDetailsChannel = "whatsapp" | "email";

/**
 * Send the lead our details on WhatsApp because of a call - requested mid-call
 * by the voice agent's send_whatsapp_details tool, or after the call when the
 * transcript shows they asked for it. Outside Meta's 24h window we send an
 * approved template (Settings → WhatsApp) when configured; otherwise (or on any
 * WhatsApp failure) we fall back to email. whatsappSentAt is only set after a
 * real WhatsApp delivery succeeds — never when we only emailed.
 */
export async function sendCallWhatsAppDetails(
  callId: string,
  topic: string,
  source: "during_call" | "after_call",
): Promise<{
  ok: boolean;
  alreadySent?: boolean;
  channel?: CallDetailsChannel;
  /** True when a Meta template was used and the rich details were also emailed. */
  alsoEmailed?: boolean;
  error?: string;
}> {
  const call = await Call.findById(callId);
  if (!call) return { ok: false, error: "Call not found" };
  if (call.whatsappSentAt) {
    return {
      ok: true,
      alreadySent: true,
      channel: "whatsapp",
      alsoEmailed: !!call.emailSentAt,
    };
  }
  // Details already went out on email (prior WhatsApp failure / fallback) — don't claim WhatsApp.
  if (call.emailSentAt) return { ok: true, alreadySent: true, channel: "email" };  if (!call.leadId) return { ok: false, error: "Test calls don't send WhatsApp messages." };
  const lead = await Lead.findById(call.leadId);
  if (!lead) return { ok: false, error: "Lead not found" };
  const agentId = String(call.agentId);

  const fail = async (error: string) => {
    await Call.updateOne({ _id: call._id }, { $set: { whatsappError: error.slice(0, 300) } });
    emitLeadUpdate(lead._id);
    return { ok: false, error };
  };

  const clearSendingLock = async () => {
    await Call.updateOne(
      { _id: call._id, whatsappError: { $regex: `^${WA_SENDING_LOCK_PREFIX}` } },
      { $unset: { whatsappError: "" } },
    );
  };

  // Claim with a short lock so mid-call + after-call can't both send. Do NOT set
  // whatsappSentAt until WhatsApp actually succeeds. Stale locks (>60s) are reclaimable.
  const fresh = await Call.findById(callId).lean();
  if (fresh?.whatsappSentAt) return { ok: true, alreadySent: true, channel: "whatsapp" };
  if (fresh?.emailSentAt) return { ok: true, alreadySent: true, channel: "email" };
  if (isFreshWhatsAppSendLock(fresh?.whatsappError)) {
    return { ok: false, error: "WhatsApp details are already being sent for this call." };
  }

  const claimed = await Call.findOneAndUpdate(
    {
      _id: call._id,
      $or: [{ whatsappSentAt: null }, { whatsappSentAt: { $exists: false } }],
    },
    { $set: { whatsappError: `${WA_SENDING_LOCK_PREFIX}${Date.now()}` } },
  );
  if (!claimed) {
    const again = await Call.findById(callId).lean();
    if (again?.whatsappSentAt) return { ok: true, alreadySent: true, channel: "whatsapp" };
    if (again?.emailSentAt) return { ok: true, alreadySent: true, channel: "email" };
    return { ok: false, error: "WhatsApp details are already being sent for this call." };
  }

  const tryEmailFallback = async (waError: string) => {
    await Call.updateOne({ _id: call._id }, { $set: { whatsappError: waError.slice(0, 300) } });
    const emailed = await sendCallEmailDetails(callId, topic);
    if (emailed.ok) {
      emitLeadUpdate(lead._id);
      return {
        ok: true as const,
        alreadySent: emailed.alreadySent,
        channel: "email" as const,
      };
    }
    emitLeadUpdate(lead._id);
    return {
      ok: false as const,
      error: `${waError} Email fallback also failed: ${emailed.error || "unknown error"}`,
    };
  };

  const target = lead.phone || lead.whatsappLid;
  if (!target) {
    await clearSendingLock();
    return tryEmailFallback("Lead has no WhatsApp number.");
  }

  const s = await getSettingsMap(agentId, [
    "whatsappEnabled", "businessWebsite", "calendlyLink", "docLink", "businessPhone",
    "callLanguage", "agentName", "waCallFollowUpTemplate", "waCallFollowUpLang",
  ]);
  if (s.whatsappEnabled === "false") {
    await clearSendingLock();
    return tryEmailFallback("WhatsApp is turned off in Settings → WhatsApp.");
  }
  const waCfg = await getWhatsAppConfig(agentId);
  if (!waCfg) {
    await clearSendingLock();
    return tryEmailFallback("WhatsApp isn't configured (Settings → WhatsApp).");
  }
  if (!(await checkUsageLimit(agentId, "messagesSent", 1))) {
    await clearSendingLock();
    return tryEmailFallback("Not enough credits for a WhatsApp message. Buy credits or upgrade your plan.");
  }

  const agent = await Agent.findById(agentId).select("name").lean();
  const senderName = s.agentName || agent?.name || "our team";
  const leadName = lead.fullName || lead.company || "there";
  let body: string;
  try {
    const history = await getLeadHistory(lead._id, { maxChars: 1500 }).catch(() => null);
    body = await generateCallFollowUpWhatsApp(agentId, {
      leadName, company: lead.company, topic, language: s.callLanguage || "English", senderName,
      history: history?.hasHistory ? history.timeline : undefined,
    });
  } catch {
    body = `Hi ${leadName}, thank you for your time on the call today. As discussed, here are our details - happy to help you take your business online.`;
  }
  // Links/contacts are added verbatim, never written by the AI.
  const details = [
    s.businessWebsite && `🌐 Website: ${withScheme(s.businessWebsite)}`,
    s.calendlyLink && `📅 Book a free call: ${s.calendlyLink}`,
    s.docLink && withScheme(s.docLink) !== withScheme(s.businessWebsite || "") && `📄 Details: ${withScheme(s.docLink)}`,
    s.businessPhone && `📞 Call us: ${s.businessPhone}`,
  ].filter(Boolean);
  const message = `${body}${details.length ? `\n\n${details.join("\n")}` : ""}\n\n- ${senderName}`;

  const needsTemplate =
    waCfg.provider === "Meta Cloud API" && (await whatsappNeedsTemplateForLead(agentId, lead._id));
  const templateName = (s.waCallFollowUpTemplate || "").trim();
  const templateLang = (s.waCallFollowUpLang || "en").trim() || "en";

  let sentVia: "freeform" | "template" | null = null;
  let storedContent = message;
  let templateMeta: Record<string, unknown> | undefined;

  try {
    if (needsTemplate) {
      if (!templateName) {
        await clearSendingLock();
        return tryEmailFallback(
          "Meta only allows free-form WhatsApp within 24h of the lead messaging you — set Call follow-up template in Settings → WhatsApp, or we email instead.",
        );
      }
      // Meta templates cannot carry our custom call text / links. We only ping WhatsApp
      // with the approved template, then email the real demo details below.
      await sendWhatsAppTemplate(waCfg, target, templateName, templateLang, []);
      sentVia = "template";
      storedContent =
        `WhatsApp template "${templateName}" sent (Meta approved copy — not the custom call text).\n` +
        `Full demo details are emailed when an address is on file.\n\n` +
        `Draft for after they reply:\n${message}`;
      templateMeta = { templateName, templateLanguage: templateLang };
    } else {
      await sendWhatsAppMessage(waCfg, target, message);
      sentVia = "freeform";
    }
  } catch (err) {
    await clearSendingLock();
    const raw = err instanceof Error ? err.message : String(err);
    const outsideWindow = /131047|re-?engagement|24 ?hour|outside the allowed window/i.test(raw);
    return tryEmailFallback(
      outsideWindow
        ? "Meta only allows free-form WhatsApp within 24h of the lead messaging you — template/email needed."
        : `WhatsApp send failed: ${raw.slice(0, 200)}`,
    );
  }

  // Real WhatsApp success — only now claim whatsappSentAt.
  await Call.updateOne(
    { _id: call._id },
    { $set: { whatsappSentAt: new Date() }, $unset: { whatsappError: "" } },
  );
  await Usage.findOneAndUpdate({ agentId, month: currentMonth() }, { $inc: { messagesSent: 1 } }, { upsert: true });
  await Conversation.findOneAndUpdate(
    { leadId: lead._id, channel: "whatsapp" },
    {
      $setOnInsert: { agentId: call.agentId },
      $push: {
        messages: {
          role: "agent",
          content: storedContent,
          timestamp: new Date(),
          meta: {
            type: "call_follow_up",
            callId: String(call._id),
            deliveryStatus: "sent",
            via: sentVia,
            ...templateMeta,
          },
        },
      },
    },
    { upsert: true },
  );
  await Activity.create({
    agentId, leadId: lead._id, leadName: lead.fullName || "Lead", channel: "whatsapp",
    event: source === "during_call" ? "WhatsApp details sent during call" : "WhatsApp details sent after call",
    detail: storedContent.slice(0, 2000),
  });

  // Template path cannot deliver custom demo links — always email the rich details too.
  let alsoEmailed = false;
  if (sentVia === "template") {
    const emailed = await sendCallEmailDetails(callId, topic);
    alsoEmailed = !!emailed.ok;
    if (!emailed.ok && emailed.error) {
      await Call.updateOne(
        { _id: call._id },
        { $set: { whatsappError: `Template sent on WhatsApp, but email failed: ${emailed.error}`.slice(0, 300) } },
      );
    }
  }

  emitLeadUpdate(lead._id);
  return { ok: true, channel: "whatsapp", alsoEmailed };
}

/**
 * A spoken address only counts once the agent has read it back and the lead
 * confirmed it, so the shape is all we can still check here. Deliberately
 * strict about the obvious dictation slips (spaces, a missing TLD, "at"/"dot"
 * left as words) rather than clever - a wrong address silently goes nowhere.
 */
export function parseSpokenEmail(raw: string): { email?: string; error?: string } {
  let v = String(raw || "").trim().toLowerCase();
  if (!v) return { error: "No email address given." };
  // Dictation leaves these as words often enough to be worth undoing.
  v = v
    .replace(/\s+at\s+the\s+rate\s+(of\s+)?/g, "@")
    .replace(/\s+at\s+/g, "@")
    .replace(/\s+dot\s+/g, ".")
    .replace(/\s+underscore\s+/g, "_")
    .replace(/\s+(dash|hyphen)\s+/g, "-")
    .replace(/\s+/g, "");
  if (!/^[^@\s]+@[^@\s.]+(\.[^@\s.]+)+$/.test(v)) {
    return { error: "That doesn't look like a complete email address." };
  }
  if (v.length > 254) return { error: "That email address is too long." };
  return { email: v };
}

/**
 * Email the lead our details - the fallback for when WhatsApp can't carry them.
 * `spokenEmail` is an address the lead gave on the call: it is validated, then
 * saved to the lead so the next channel has it too.
 */
export async function sendCallEmailDetails(
  callId: string,
  topic: string,
  spokenEmail?: string,
): Promise<{ ok: boolean; alreadySent?: boolean; error?: string }> {
  const call = await Call.findById(callId);
  if (!call) return { ok: false, error: "Call not found" };
  if (call.emailSentAt) return { ok: true, alreadySent: true };
  if (!call.leadId) return { ok: false, error: "Test calls don't send email." };
  const lead = await Lead.findById(call.leadId);
  if (!lead) return { ok: false, error: "Lead not found" };
  const agentId = String(call.agentId);

  const fail = async (error: string) => {
    await Call.updateOne({ _id: call._id }, { $set: { emailError: error.slice(0, 300) } });
    emitLeadUpdate(lead._id);
    return { ok: false, error };
  };

  let target: string | undefined = lead.email || undefined;
  if (spokenEmail) {
    const parsed = parseSpokenEmail(spokenEmail);
    if (parsed.error) return { ok: false, error: `${parsed.error} Please ask them to say it again.` };
    target = parsed.email;
  }
  if (!target) return fail("We have no email address for this lead - ask them for one.");

  const cfg = await getEmailConfig(agentId);
  if (!cfg) return fail("Email isn't configured (Settings → Email).");
  if (!(await checkUsageLimit(agentId, "emailsSent", 1))) return fail("Not enough credits for an email. Buy credits or upgrade your plan.");

  // Claim the send so the in-call tool and any retry can't both go out.
  const claimed = await Call.findOneAndUpdate(
    { _id: call._id, $or: [{ emailSentAt: null }, { emailSentAt: { $exists: false } }] },
    { $set: { emailSentAt: new Date() }, $unset: { emailError: "" } },
  );
  if (!claimed) return { ok: true, alreadySent: true };

  const s = await getSettingsMap(agentId, ["businessWebsite", "calendlyLink", "docLink", "businessPhone", "callLanguage", "agentName"]);
  const agent = await Agent.findById(agentId).select("name").lean();
  const senderName = s.agentName || agent?.name || "our team";
  const leadName = lead.fullName || lead.company || "there";
  let body: string;
  try {
    const history = await getLeadHistory(lead._id, { maxChars: 1500 }).catch(() => null);
    body = await generateCallFollowUpWhatsApp(agentId, {
      leadName, company: lead.company, topic, language: s.callLanguage || "English", senderName,
      history: history?.hasHistory ? history.timeline : undefined,
    });
  } catch {
    body = `Hi ${leadName}, thank you for your time on the call today. As discussed, here are our details.`;
  }
  // Same rule as WhatsApp: links and numbers are ours, never written by the AI.
  const details = [
    s.businessWebsite && `Website: ${withScheme(s.businessWebsite)}`,
    s.calendlyLink && `Book a free call: ${s.calendlyLink}`,
    s.docLink && withScheme(s.docLink) !== withScheme(s.businessWebsite || "") && `Details: ${withScheme(s.docLink)}`,
    s.businessPhone && `Call us: ${s.businessPhone}`,
  ].filter(Boolean);
  const message = `${body}${details.length ? `\n\n${details.join("\n")}` : ""}\n\n- ${senderName}`;
  const subject = `As discussed on our call - ${senderName}`;

  try {
    await sendEmail(cfg, target, subject, message);
  } catch (err) {
    await Call.updateOne({ _id: call._id }, { $set: { emailSentAt: null } });
    return fail(`Email send failed: ${(err instanceof Error ? err.message : String(err)).slice(0, 200)}`);
  }

  // Only keep an address the send actually worked for.
  if (target !== lead.email) {
    await Lead.updateOne({ _id: lead._id }, {
      $set: { email: target },
      $push: { history: { field: "email", from: lead.email || "-", to: target, by: "AI Voice Agent", at: new Date(), note: "Given by the lead on a call" } },
    });
  }

  await Usage.findOneAndUpdate({ agentId, month: currentMonth() }, { $inc: { emailsSent: 1 } }, { upsert: true });
  await Conversation.findOneAndUpdate(
    { leadId: lead._id, channel: "email" },
    {
      $setOnInsert: { agentId: call.agentId },
      $push: { messages: { role: "agent", content: `Subject: ${subject}\n\n${message}`, timestamp: new Date(), meta: { type: "call_follow_up", callId: String(call._id) } } },
    },
    { upsert: true }
  );
  await Activity.create({
    agentId, leadId: lead._id, leadName: lead.fullName || "Lead", channel: "email",
    event: "Email details sent during call",
    detail: `To: ${target}\n\n${message}`.slice(0, 2000),
  });
  emitLeadUpdate(lead._id);
  return { ok: true };
}

/** Record a call the user is placing from their own phone (tel: link). */
export async function logManualCall(lead: ILead): Promise<ICall> {
  const to = normalizeDialableNumber(lead.phone) ?? lead.phone;
  const call = await Call.create({
    agentId: lead.agentId,
    leadId: lead._id,
    mode: "manual",
    provider: "manual",
    to,
    status: "logged",
    active: false,
    token: crypto.randomBytes(8).toString("hex"),
    finalizedAt: new Date(),
  });
  const set: Record<string, unknown> = { lastContactedAt: new Date() };
  if (lead.status === "new") set.status = "in_outreach";
  if (lead.pipelineStage === "new") set.pipelineStage = "contacted";
  await Lead.updateOne({ _id: lead._id }, {
    $set: set,
    $inc: { outreachAttempts: 1 },
    $push: { history: { field: "call", from: "-", to: `Manual call to ${lead.phone}`, by: "User", at: new Date() } },
  });
  await Activity.create({
    agentId: lead.agentId, leadId: lead._id, leadName: lead.fullName || "Lead", channel: "call",
    event: "Manual Call Logged", detail: `Outbound call to ${lead.phone}`,
  });
  emitLeadUpdate(lead._id);
  return call;
}

/** Load a call only if the callback carries its secret token. */
export async function verifyCallToken(callId: string | null, token: string | null): Promise<ICall | null> {
  if (!callId || !token || !Types.ObjectId.isValid(callId)) return null;
  const call = await Call.findById(callId).select("+token");
  if (!call?.token) return null;
  const a = Buffer.from(call.token);
  const b = Buffer.from(token);
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? call : null;
}

/** Plivo answered the call: mark it live. Returns false if the call already ended. */
export async function markCallAnswered(call: ICall, callUuid?: string | null): Promise<boolean> {
  const updated = await Call.findOneAndUpdate(
    { _id: call._id, status: { $in: ACTIVE_CALL_STATUSES } },
    { $set: { status: "in_progress", ...(callUuid ? { callUuid } : {}) }, $min: { answeredAt: new Date() } },
    { new: true }
  );
  emitLeadUpdate(call.leadId);
  return !!updated;
}

export async function markCallRinging(call: ICall) {
  await Call.updateOne({ _id: call._id, status: "queued" }, { $set: { status: "ringing" } });
  emitLeadUpdate(call.leadId);
}

export async function recordCallError(call: ICall, error: string) {
  await Call.updateOne({ _id: call._id }, { $set: { error: error.slice(0, 500) } });
}

export async function saveCallRecording(call: ICall, params: Record<string, string>) {
  const set: Record<string, unknown> = {};
  if (params.RecordUrl) set.recordingUrl = params.RecordUrl;
  const secs = Number(params.RecordingDuration);
  if (Number.isFinite(secs) && secs > 0) set.recordingDurationSec = Math.round(secs);
  if (Object.keys(set).length) {
    await Call.updateOne({ _id: call._id }, { $set: set });
    emitLeadUpdate(call.leadId);
  }
}

/** True when the AI/bridge failed after (or before) the PSTN leg — not a successful answered call. */
export function isInfraCallFailure(error?: string | null): boolean {
  if (!error) return false;
  return /elevenlabs|session failed|gemini|api key|agent.*(unavail|not available)|not available|did not respond|plivo connection error|unable to connect|bridge|override for field/i.test(error);
}

function terminalStatusFromPlivo(params: Record<string, string>, answered: boolean): CallStatus {
  const status = (params.CallStatus || "").toLowerCase();
  const cause = `${params.HangupCauseName || ""} ${params.HangupCause || ""}`;
  const duration = Number(params.Duration) || 0;
  if (/machine/i.test(cause)) return "voicemail";
  if (status === "busy") return "busy";
  if (status === "no-answer" || status === "timeout") return "no_answer";
  if (status === "cancel") return "canceled";
  if (status === "failed") return answered ? "completed" : "failed";
  if (status === "completed") return answered || duration > 0 ? "completed" : "no_answer";
  return answered ? "completed" : "failed";
}

/** Plivo hangup callback: the call is over (answered or not). */
export async function markCallEnded(call: ICall, params: Record<string, string>) {
  const answered = !!call.answeredAt;
  // Bridge may have already written an infra error (ElevenLabs down, etc.) — never label those completed.
  const status = isInfraCallFailure(call.error) ? "failed" : terminalStatusFromPlivo(params, answered);
  const duration = Number(params.Duration);
  const bill = Number(params.BillDuration);
  await Call.updateOne({ _id: call._id }, {
    $set: {
      status,
      active: false,
      endedAt: new Date(),
      ...(params.CallUUID ? { callUuid: params.CallUUID } : {}),
      ...(Number.isFinite(duration) ? { durationSec: duration } : {}),
      ...(Number.isFinite(bill) ? { billDurationSec: bill } : {}),
      hangupCause: params.HangupCauseName || params.HangupCause || undefined,
    },
  });
  const ended = await Call.findById(call._id);
  if (ended) await settleCallMinuteCredits(ended).catch((e) => console.error("[Call] credit settle failed:", e));
  emitLeadUpdate(call.leadId);

  if (status === "completed" && !call.bridgeEndedAt) {
    // The bridge normally finalizes once it has flushed the transcript; this is the safety net.
    setTimeout(() => { finalizeCall(String(call._id)).catch((e) => console.error("[Call] finalize failed:", e)); }, 8000);
  } else {
    await finalizeCall(String(call._id));
  }
}

/**
 * Called by the bridge after the media stream closes. If Plivo's hangup callback
 * never arrives, close the call out ourselves after a grace period.
 */
export async function onBridgeEnded(call: ICall) {
  const fresh = await Call.findById(call._id);
  if (!fresh) return;
  if (!fresh.active) {
    await finalizeCall(String(call._id));
    return;
  }
  setTimeout(async () => {
    try {
      const late = await Call.findById(call._id);
      if (late?.active) {
        const end = late.bridgeEndedAt ?? new Date();
        const durationSec = late.answeredAt ? Math.round((end.getTime() - late.answeredAt.getTime()) / 1000) : 0;
        const status = isInfraCallFailure(late.error) || !late.answeredAt ? "failed" : "completed";
        await Call.updateOne({ _id: call._id, active: true }, {
          $set: { status, active: false, endedAt: end, durationSec },
        });
      }
      await finalizeCall(String(call._id));
    } catch (e) {
      console.error("[Call] bridge-end fallback failed:", e);
    }
  }, 30000);
}

const STATUS_EVENT: Partial<Record<CallStatus, string>> = {
  completed: "AI Call Completed",
  no_answer: "Call Not Answered",
  busy: "Call Busy",
  failed: "AI Call Failed",
  canceled: "Call Canceled",
  voicemail: "Call Reached Voicemail",
};

export function formatCallDuration(sec?: number): string {
  const s = Math.max(0, Math.round(sec || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * Close out a finished call exactly once: analyze the transcript, then update
 * the lead, activity feed and the call conversation thread.
 */
export async function finalizeCall(callId: string) {
  // Reclassify answered-but-broken AI sessions before we lock finalizedAt.
  await Call.updateOne(
    {
      _id: callId,
      status: "completed",
      error: { $regex: /elevenlabs|session failed|gemini|api key|agent.*(unavail|not available)|not available|did not respond|plivo connection error|unable to connect|bridge|override for field/i },
    },
    { $set: { status: "failed" } }
  );

  const call = await Call.findOneAndUpdate(
    { _id: callId, finalizedAt: null, status: { $nin: ACTIVE_CALL_STATUSES } },
    { $set: { finalizedAt: new Date() } },
    { new: true }
  );
  if (!call) return;

  // Bridge may write the error after Plivo already marked the call completed.
  if (call.status === "completed" && isInfraCallFailure(call.error)) {
    call.status = "failed";
    await Call.updateOne({ _id: call._id }, { $set: { status: "failed" } });
  }

  const agentId = String(call.agentId);
  const leadSpoke = call.transcript.some((t) => t.role === "lead" && t.content.trim().length > 0);

  let whatsappTopic: string | null = null;
  if (call.status === "completed" && leadSpoke) {
    try {
      const analysis = await analyzeCallTranscript(agentId, call.transcript);
      if (call.leadId && !call.isTest) {
        await applyAiFieldValues(agentId, call.leadId, analysis.fields, "AI call").catch((e) => console.error("[Call] field update failed:", e));
      }
      call.summary = analysis.summary;
      call.sentiment = analysis.sentiment;
      call.outcome = analysis.outcome;
      if (analysis.whatsappFollowUp) whatsappTopic = analysis.followUpTopic || analysis.summary;
    } catch (err) {
      console.error("[Call] transcript analysis failed:", err instanceof Error ? err.message : err);
    }
  } else if (call.status === "completed") {
    call.outcome = "no_decision";
    call.summary = call.transcript.length ? "The lead didn't respond to the agent." : "No conversation was captured.";
  }
  await Call.updateOne({ _id: call._id }, { $set: { summary: call.summary, sentiment: call.sentiment, outcome: call.outcome } });

  if (call.isTest || !call.leadId) return;
  const lead = await Lead.findById(call.leadId);
  if (!lead) return;

  const duration = formatCallDuration(call.durationSec);
  const baseEvent = STATUS_EVENT[call.status] ?? "Call Ended";
  const INBOUND_EVENT: Partial<Record<CallStatus, string>> = {
    completed: "Incoming AI Call Completed", failed: "Incoming AI Call Failed", canceled: "Incoming Call Canceled", no_answer: "Incoming Call Missed",
  };
  const eventName = call.direction === "inbound" ? INBOUND_EVENT[call.status] ?? "Incoming Call Ended" : baseEvent;
  const detailParts = [
    call.status === "completed" ? `Duration ${duration}` : call.hangupCause,
    call.outcome && call.status === "completed" ? `Outcome: ${call.outcome.replace(/_/g, " ")}` : null,
    call.summary,
    call.error ? `Note: ${call.error}` : null,
  ].filter(Boolean);

  await Activity.create({
    agentId, leadId: lead._id, leadName: lead.fullName || "Lead", channel: "call",
    event: eventName, detail: detailParts.join(" · ").slice(0, 2000),
  });

  const set: Record<string, unknown> = {};
  const unset: Record<string, ""> = {};
  const inc: Record<string, number> = {};
  const reached = call.status === "completed" || call.status === "voicemail";
  if (reached && lead.pipelineStage === "new") set.pipelineStage = "contacted";
  // Nobody was reached and nothing else contacted this lead: put it back in the queue.
  if (!reached && lead.pipelineStage === "new" && lead.status === "in_outreach") {
    set.status = "new";
    set.outreachStatus = "none";
    if (call.status === "failed" && isInfraCallFailure(call.error)) {
      // Our side failed (ElevenLabs/bridge): not the lead's attempt, no 24 h cooldown.
      unset.lastContactedAt = "";
      if ((lead.outreachAttempts ?? 0) > 0) inc.outreachAttempts = -1;
      set.lastOutreachError = `Call failed on our side: ${call.error ?? "AI agent error"}`.slice(0, 500);
    } else {
      set.lastOutreachError = `Not reached: ${STATUS_EVENT[call.status] ?? call.status}`;
    }
  }
  if (call.status === "completed" && leadSpoke) {
    if (call.outcome === "not_interested" && lead.status !== "meeting_booked") {
      set.status = "closed";
      set.pipelineStage = "closed";
    } else {
      if (lead.status === "new" || lead.status === "in_outreach") set.status = "replied";
      if (lead.pipelineStage === "new" || lead.pipelineStage === "contacted") set.pipelineStage = "replied";
      // A closed lead who rang US and talked: they're back - reopen.
      if (call.direction === "inbound" && lead.status === "closed") {
        set.status = "replied";
        set.pipelineStage = "replied";
      }
    }
  }
  // Keep in sync with OUTCOME_GROUPS.interested (+ callback) in voice/calls route.
  const POSITIVE: Record<string, string> = {
    interested: "Showed interest on the call",
    meeting_requested: "Agreed to a meeting on the call",
    callback_requested: "Asked to be called back",
    high_intent: "Showed high intent on the call",
    engaged: "Engaged positively on the call",
  };
  if (call.status === "completed" && leadSpoke && call.outcome && POSITIVE[call.outcome]) {
    await notifyOwnerOfInterest({
      agentId,
      lead,
      channel: "call",
      reason: POSITIVE[call.outcome],
      said: call.summary || undefined,
    });
  } else if (call.status === "completed" && leadSpoke && call.outcome === "not_interested") {
    await notifyOwnerOfNotInterested({
      agentId,
      lead,
      channel: "call",
      reason: "Said not interested on the call",
      said: call.summary || undefined,
    });
  } else if (call.status === "no_answer" || call.status === "busy" || call.outcome === "no_answer") {
    await notifyOwnerOfMissedCall({
      agentId,
      lead,
      channel: "call",
      reason: call.status === "busy" ? "Line was busy" : "Call was not answered",
      said: call.summary || undefined,
    });
  }

  await Lead.updateOne({ _id: lead._id }, {
    ...(Object.keys(set).length ? { $set: set } : {}),
    ...(Object.keys(unset).length ? { $unset: unset } : {}),
    ...(Object.keys(inc).length ? { $inc: inc } : {}),
    $push: {
      history: {
        field: "call", from: "in_call", to: call.status, by: "AI Voice Agent", at: new Date(),
        note: (call.status === "completed" ? `${duration}${call.summary ? ` - ${call.summary}` : ""}` : call.hangupCause || "").slice(0, 500),
      },
    },
  });

  const content = call.status === "completed"
    ? `📞 AI call · ${duration}${call.sentiment ? ` · ${call.sentiment}` : ""}${call.summary ? `\n${call.summary}` : ""}`
    : `📞 AI call - ${eventName.toLowerCase()}${call.hangupCause ? ` (${call.hangupCause})` : ""}`;
  await Conversation.findOneAndUpdate(
    { leadId: lead._id, channel: "call" },
    {
      $setOnInsert: { agentId: call.agentId },
      $push: { messages: { role: "agent", content, timestamp: new Date(), meta: { type: "call_summary", callId: String(call._id) } } },
    },
    { upsert: true }
  );
  emitLeadUpdate(lead._id);

  // The lead asked for details / a meeting was agreed, and the agent didn't send them mid-call.
  if (whatsappTopic && !call.whatsappSentAt) {
    await sendCallWhatsAppDetails(String(call._id), whatsappTopic, "after_call")
      .catch((err) => console.error("[Call] after-call WhatsApp failed:", err));
  }
}

/**
 * A call error as a customer should read it. Setup problems (provider, keys, numbers,
 * the bridge, settings pages) are the admin's to fix, so they get one plain sentence;
 * problems the customer can act on (bad number, calling hours, plan limits) pass through.
 */
export function customerCallError(error: string | undefined): string {
  const msg = error || "The call couldn't be placed.";
  if (/plivo|elevenlabs|gemini|vapi|twilio|api key|agent id|settings →|PUBLIC_APP_URL|bridge|npm run|\.env|caller phone|callback/i.test(msg)) {
    console.error("[call] setup problem hidden from the customer:", msg);
    return "Calls aren't ready right now - your admin needs to check the call setup.";
  }
  return msg;
}
