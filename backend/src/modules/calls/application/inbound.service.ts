import crypto from "crypto";
import { friendlyErrorLine } from "@/shared/lib/friendly-error";
import { Types } from "mongoose";
import { Agent } from "@/infrastructure/db/models/Agent";
import { Call, ICall } from "@/infrastructure/db/models/Call";
import { Lead, ILead } from "@/infrastructure/db/models/Lead";
import { Activity } from "@/infrastructure/db/models/Activity";
import { Setting } from "@/infrastructure/db/models/Setting";
import { Usage } from "@/infrastructure/db/models/Usage";
import { eventEmitter } from "@/shared/events/event-bus";
import { checkUsageLimit } from "@/shared/lib/usage-check";
import { currentMonth } from "@/shared/lib/utils/date";
import {
  buildPlivoHangupXml, buildPlivoSpeakXml, buildPlivoStreamXml, normalizeDialableNumber,
} from "@/infrastructure/providers/plivo.provider";
import { getSettingsMap, getVoiceConfig, VoiceConfig } from "@/modules/settings/application/settings.service";
import { getPlaybook } from "@/modules/settings/application/playbook.service";
import { buildInboundCallInstructions } from "@/modules/calls/application/call-prompt";
import { callPreflight } from "@/modules/calls/application/call-preflight";
import { automatedCallWindowError, markCallEnded } from "@/modules/calls/application/call.service";
import { notifyOwnerOfInboundCall } from "@/modules/messaging/application/owner-alert.service";

/**
 * Incoming AI calls.
 *
 * Who sets what:
 * - Platform admin (per workspace): the Plivo account + number (Voice Calls), and
 *   "Incoming calls allowed" (inboundAllowed). "Connect number" points the Plivo
 *   number at our answer/hang-up addresses.
 * - Customer (workspace owner/admin): inboundMode Off / Always / Calling hours only,
 *   the greeting, the after-hours message, and their own numbers that forward here.
 *
 * A customer's OWN number works by call forwarding: they forward it to the
 * workspace's Plivo number. Outbound calls always show the Plivo number (Indian
 * rules: the caller ID must belong to the line placing the call).
 */

export type InboundMode = "Off" | "Always" | "Calling hours only";
export const INBOUND_MODES: InboundMode[] = ["Off", "Always", "Calling hours only"];

/** More calls than this from one number in an hour are refused (spam / redial loops). */
export const MAX_CALLS_PER_CALLER_PER_HOUR = 5;
/** Plivo waits a few seconds for the answer XML: the AI prompt must be ready by then. */
const PROMPT_BUDGET_MS = 3500;
/** A customer may list this many of their own numbers. */
export const MAX_OWN_NUMBERS = 5;

export interface InboundSettings {
  allowed: boolean;
  mode: InboundMode;
  greeting: string;
  afterHoursMessage: string;
  ownNumbers: string[];
}

function secret(): string {
  return process.env.AUTH_SECRET || process.env.CRON_SECRET || "salesos-dev-secret";
}

/** Per-workspace key in the answer/hang-up URLs, so nobody else can fake calls into a workspace. */
export function inboundKey(agentId: string): string {
  return crypto.createHmac("sha256", secret()).update(`plivo-inbound:${agentId}`).digest("hex").slice(0, 32);
}

export function verifyInboundKey(agentId: string | null | undefined, key: string | null | undefined): boolean {
  if (!agentId || !key || !Types.ObjectId.isValid(agentId)) return false;
  const a = Buffer.from(inboundKey(agentId));
  const b = Buffer.from(String(key));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function inboundUrls(agentId: string, base: string): { answerUrl: string; hangupUrl: string } {
  const q = `agentId=${agentId}&key=${inboundKey(agentId)}`;
  const root = base.replace(/\/$/, "");
  return {
    answerUrl: `${root}/api/calls/plivo-inbound?${q}`,
    hangupUrl: `${root}/api/calls/plivo-inbound?${q}&event=hangup`,
  };
}

/** "+91 98765 43210, 098765…" -> ["919876543210", …] (dialable, de-duplicated). */
export function parseOwnNumbers(raw: string | undefined | null): string[] {
  const out: string[] = [];
  for (const part of String(raw || "").split(/[,;\n]+/)) {
    const digits = part.replace(/\D/g, "");
    if (!digits) continue;
    const ten = digits.length === 11 && digits.startsWith("0") ? digits.slice(1) : digits;
    const n = normalizeDialableNumber(ten.length === 10 ? `91${ten}` : ten);
    if (n && !out.includes(n)) out.push(n);
  }
  return out;
}

export async function getInboundSettings(agentId: string): Promise<InboundSettings> {
  const m = await getSettingsMap(agentId, ["inboundAllowed", "inboundMode", "inboundGreeting", "inboundAfterHoursMessage", "ownNumbers"]);
  const mode = (INBOUND_MODES as string[]).includes(m.inboundMode) ? (m.inboundMode as InboundMode) : "Off";
  return {
    allowed: m.inboundAllowed === "true",
    mode,
    greeting: (m.inboundGreeting || "").trim(),
    afterHoursMessage: (m.inboundAfterHoursMessage || "").trim(),
    ownNumbers: parseOwnNumbers(m.ownNumbers),
  };
}

/**
 * Check a customer's own-number list before saving. Returns an error sentence,
 * or the cleaned value to store.
 */
export async function validateOwnNumbers(agentId: string, raw: string): Promise<{ ok: true; value: string } | { ok: false; error: string }> {
  for (const part of String(raw || "").split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean)) {
    if (!parseOwnNumbers(part).length) return { ok: false, error: `"${part}" doesn't look like a phone number.` };
  }
  const nums = parseOwnNumbers(raw);
  if (nums.length > MAX_OWN_NUMBERS) return { ok: false, error: `Add at most ${MAX_OWN_NUMBERS} of your own numbers.` };
  for (const n of nums) {
    if (n.length < 11 || n.length > 15) return { ok: false, error: `"+${n}" doesn't look like a full phone number with country code.` };
  }
  const cfg = await getVoiceConfig(agentId);
  const line = normalizeDialableNumber(cfg.callerPhone);
  if (line && nums.includes(line)) {
    return { ok: false, error: `+${line} is already the AI's own number - list the numbers that FORWARD to it (your mobile or office number).` };
  }
  if (nums.length) {
    // The same own number can't belong to two businesses: forwarded calls would land in the wrong place.
    const agent = await Agent.findById(agentId).select("organizationId").lean();
    const others = await Setting.find({ key: "ownNumbers", agentId: { $ne: agentId } }).select("agentId value").lean();
    for (const row of others) {
      const clash = parseOwnNumbers(row.value).find((n) => nums.includes(n));
      if (!clash) continue;
      const other = await Agent.findById(row.agentId).select("organizationId deletedAt").lean();
      if (!other || other.deletedAt) continue;
      const sameOrg = agent?.organizationId && String(other.organizationId) === String(agent.organizationId);
      return {
        ok: false,
        error: sameOrg
          ? `+${clash} is already listed in another workspace of your business. A number can forward to one workspace only.`
          : `+${clash} is already used by another account. Contact support if this is your number.`,
      };
    }
  }
  return { ok: true, value: nums.map((n) => `+${n}`).join(", ") };
}

/**
 * The customer's own number a forwarded call came through, when the phone
 * network passes it on (Plivo ForwardedFrom, or the SIP Diversion header).
 * Many Indian networks don't - then we simply don't know, and that's fine.
 */
export function forwardedNumber(p: Record<string, string | undefined>): string | undefined {
  const raw = p.ForwardedFrom || p.Diversion || p["SIP-H-Diversion"] || "";
  const m = raw.match(/\+?\d[\d\s-]{8,}/);
  return m ? normalizeDialableNumber(m[0]) || undefined : undefined;
}

function last10(n: string): string {
  return n.replace(/\D/g, "").slice(-10);
}

function isHiddenCaller(raw: string | undefined): boolean {
  const d = (raw || "").replace(/\D/g, "");
  return d.length < 6 || /anonymous|private|unknown|restricted/i.test(raw || "");
}

function xmlSpeak(text: string, cfg: VoiceConfig) {
  return buildPlivoSpeakXml(text, cfg.callLanguage === "Hindi" || cfg.callLanguage === "Hinglish" ? "hi-IN" : "en-IN");
}

function sameNumber(a: string | undefined, b: string | undefined) {
  const x = last10(a || "");
  return !!x && x === last10(b || "");
}

/**
 * Which workspace takes this call. The Plivo number's URL names a home workspace;
 * if a sibling workspace of the same business shares that number and already
 * knows the caller, that one wins (same rule as WhatsApp). Never crosses businesses.
 */
async function resolveWorkspace(homeId: string, to: string, from: string): Promise<string> {
  const home = await Agent.findById(homeId).select("organizationId").lean();
  if (!home?.organizationId || !from) return homeId;
  const siblings = await Agent.find({ organizationId: home.organizationId, deletedAt: null, _id: { $ne: homeId } }).select("_id").lean();
  if (!siblings.length) return homeId;
  const sharing: string[] = [];
  for (const s of siblings) {
    const cfg = await getVoiceConfig(String(s._id));
    if (sameNumber(cfg.callerPhone, to)) sharing.push(String(s._id));
  }
  if (!sharing.length) return homeId;
  const lead = await Lead.findOne({
    agentId: { $in: [homeId, ...sharing] },
    deletedAt: null,
    phone: new RegExp(`${last10(from)}$`),
  }).sort({ lastContactedAt: -1, updatedAt: -1 }).select("agentId").lean();
  return lead ? String(lead.agentId) : homeId;
}

async function findOrCreateLead(agentId: string, from: string, hidden: boolean): Promise<ILead | null> {
  if (hidden) return null;
  const existing = await Lead.findOne({ agentId, deletedAt: null, phone: new RegExp(`${last10(from)}$`) })
    .sort({ updatedAt: -1 });
  if (existing) return existing;
  const phone = `+${from}`;
  const lead = await Lead.create({
    agentId,
    firstName: "Caller",
    lastName: last10(from).slice(-4),
    fullName: `Caller ${phone}`,
    phone,
    source: "Inbound call",
    status: "new",
    pipelineStage: "new",
    tags: ["inbound-call"],
    channels: ["call", "whatsapp"],
    history: [{ field: "source", from: "-", to: "Inbound call", by: "AI Voice Agent", at: new Date(), note: "Created when they called us" }],
  });
  await Agent.findByIdAndUpdate(agentId, { $inc: { leadCount: 1 } });
  return lead;
}

/** A call we didn't put through to the AI: keep a record, tell the owner. */
async function recordMissed(opts: {
  agentId: string;
  lead: ILead | null;
  from: string;
  to: string;
  callUuid?: string;
  forwardedFrom?: string;
  status: "no_answer" | "failed" | "canceled";
  reason: string;
  alert: boolean;
}) {
  const call = await Call.create({
    agentId: opts.agentId,
    leadId: opts.lead?._id ?? null,
    mode: "ai",
    provider: "plivo",
    direction: "inbound",
    to: opts.to,
    from: opts.from,
    forwardedFrom: opts.forwardedFrom,
    status: opts.status,
    active: false,
    token: crypto.randomBytes(24).toString("hex"),
    callUuid: opts.callUuid,
    error: opts.reason.slice(0, 500),
    endedAt: new Date(),
    finalizedAt: new Date(),
    transcript: [],
  });
  if (opts.lead) {
    await Activity.create({
      agentId: opts.agentId, leadId: opts.lead._id, leadName: opts.lead.fullName || "Caller", channel: "call",
      event: "Incoming call missed", detail: opts.reason,
    });
    await Lead.updateOne({ _id: opts.lead._id }, {
      $push: { history: { field: "call", from: "-", to: "incoming call missed", by: "AI Voice Agent", at: new Date(), note: opts.reason.slice(0, 500) } },
    });
    eventEmitter.emit("message", { leadId: String(opts.lead._id) });
    if (opts.alert) {
      void notifyOwnerOfInboundCall({
        agentId: opts.agentId,
        lead: opts.lead,
        channel: "call",
        reason: `Missed - ${friendlyErrorLine(opts.reason)}. Please call them back.`.replace(/\.\./g, "."),
      });
    }
  }
  return call;
}

export interface InboundParams {
  agentId?: string;
  key?: string;
  From?: string;
  To?: string;
  CallUUID?: string;
  ForwardedFrom?: string;
  Direction?: string;
  [k: string]: string | undefined;
}

/**
 * Plivo answer URL for incoming calls. Always returns XML - never leaves the
 * caller in silence: either the AI stream, or a short spoken message + hang-up.
 */
export async function answerInboundCall(p: InboundParams, baseUrl: string | null): Promise<string> {
  if (!verifyInboundKey(p.agentId, p.key)) return buildPlivoHangupXml();
  const homeId = String(p.agentId);
  const from = normalizeDialableNumber(p.From) || "";
  const to = normalizeDialableNumber(p.To) || String(p.To || "").replace(/\D/g, "");
  const hidden = isHiddenCaller(p.From);
  const callUuid = p.CallUUID || undefined;

  // Plivo retried the answer URL: give the same call back, don't start a second one.
  if (callUuid) {
    const again = await Call.findOne({ callUuid, direction: "inbound" }).select("+token");
    if (again) {
      if (!again.active || !baseUrl) return buildPlivoHangupXml();
      const cfg = await getVoiceConfig(String(again.agentId));
      return streamXml(again, again.token, cfg, baseUrl);
    }
  }

  const agentId = await resolveWorkspace(homeId, to, hidden ? "" : from);
  const agent = await Agent.findById(agentId).select("status deletedAt name").lean();
  if (!agent || agent.deletedAt) return buildPlivoHangupXml();

  const [cfg, inbound, playbook] = await Promise.all([getVoiceConfig(agentId), getInboundSettings(agentId), getPlaybook(agentId)]);
  const brand = playbook.brandName || agent.name || "us";
  const forwardedFrom = forwardedNumber(p);
  const viaOwn = forwardedFrom && inbound.ownNumbers.includes(forwardedFrom) ? forwardedFrom : undefined;

  // Spam / redial loop: same caller too often.
  if (!hidden) {
    const recent = await Call.countDocuments({
      agentId, direction: "inbound", from, createdAt: { $gte: new Date(Date.now() - 60 * 60 * 1000) },
    });
    if (recent >= MAX_CALLS_PER_CALLER_PER_HOUR) return buildPlivoHangupXml();
  }

  const lead = await findOrCreateLead(agentId, from, hidden);
  const base = { agentId, lead, from: hidden ? "hidden" : from, to, callUuid, forwardedFrom: viaOwn };

  // Switched off by the admin or the customer, or the workspace isn't live.
  if (!inbound.allowed || inbound.mode === "Off" || agent.status !== "active") {
    const why = !inbound.allowed ? "Incoming calls aren't enabled for this workspace."
      : inbound.mode === "Off" ? "Incoming calls are switched off."
      : "The workspace isn't live (unpublished).";
    await recordMissed({ ...base, status: "canceled", reason: why, alert: true });
    return xmlSpeak(inbound.afterHoursMessage || `Thank you for calling ${brand}. We can't take your call right now. We will call you back soon.`, cfg);
  }

  // Business hours.
  if (inbound.mode === "Calling hours only") {
    const outside = automatedCallWindowError(cfg);
    if (outside) {
      await recordMissed({ ...base, status: "no_answer", reason: `Called outside business hours. ${outside}`, alert: true });
      return xmlSpeak(inbound.afterHoursMessage || `Thank you for calling ${brand}. We are closed right now. We will call you back during business hours.`, cfg);
    }
  }

  // Everything the AI needs must work (hours already handled above).
  const pre = await callPreflight(agentId, { live: false, needLine: true, skipHours: true });
  if (pre.state !== "ready") {
    await recordMissed({ ...base, status: "failed", reason: `The AI couldn't answer: ${pre.reason}`, alert: true });
    return xmlSpeak(
      pre.state === "wait"
        ? `Thank you for calling ${brand}. All our lines are busy right now. We will call you back shortly.`
        : `Thank you for calling ${brand}. We can't take your call right now. We will call you back shortly.`,
      cfg,
    );
  }
  if (!baseUrl) {
    await recordMissed({ ...base, status: "failed", reason: "No public address for the call audio (PUBLIC_APP_URL).", alert: true });
    return xmlSpeak(`Thank you for calling ${brand}. We will call you back shortly.`, cfg);
  }
  // Reserve the first minute (same as outbound).
  if (!(await checkUsageLimit(agentId, "callsMade", 1))) {
    await recordMissed({ ...base, status: "failed", reason: "Out of call credits - the AI couldn't answer.", alert: true });
    return xmlSpeak(`Thank you for calling ${brand}. We can't take your call right now. We will call you back shortly.`, cfg);
  }

  // The prompt must be ready fast; fall back to a short one rather than keep the caller waiting.
  const instructions = await Promise.race([
    buildInboundCallInstructions(agentId, cfg, lead, hidden ? "" : from, { greeting: inbound.greeting, viaOwnNumber: viaOwn ? `+${viaOwn}` : undefined }),
    new Promise<null>((r) => setTimeout(() => r(null), PROMPT_BUDGET_MS)),
  ]).catch(() => null);
  const prompt = instructions?.prompt
    ?? `You are answering the phone for ${brand}. Be warm and brief, find out what the caller needs, help, and offer to have the team call back. End with a short goodbye and the end_call tool.`;
  const firstMessage = instructions?.firstMessage ?? `Hello, thank you for calling ${brand}. How can I help you?`;

  const token = crypto.randomBytes(24).toString("hex");
  const doc = {
    agentId,
    mode: "ai" as const,
    provider: "plivo" as const,
    direction: "inbound" as const,
    to,
    from: hidden ? "hidden" : from,
    forwardedFrom: viaOwn,
    status: "in_progress" as const,
    active: true,
    token,
    callUuid,
    answeredAt: new Date(),
    aiPrompt: prompt,
    aiFirstMessage: firstMessage,
    transcript: [],
  };
  let call: ICall;
  try {
    call = await Call.create({ ...doc, leadId: lead?._id ?? null });
  } catch (err) {
    // The lead already has a live call (e.g. we're dialling them right now): still answer.
    if ((err as { code?: number }).code !== 11000) throw err;
    call = await Call.create({ ...doc, leadId: null });
  }

  await Usage.findOneAndUpdate({ agentId, month: currentMonth() }, { $inc: { callsMade: 1, callMinutes: 1 } }, { upsert: true });
  if (lead) {
    await Activity.create({
      agentId, leadId: lead._id, leadName: lead.fullName || "Caller", channel: "call",
      event: "Incoming AI call", detail: `${hidden ? "Hidden number" : `+${from}`} called${viaOwn ? ` your number +${viaOwn}` : ` +${to}`}; the AI answered.`,
    });
    await Lead.updateOne({ _id: lead._id }, {
      $set: { lastContactedAt: new Date() },
      $push: { history: { field: "call", from: "-", to: "incoming AI call", by: "AI Voice Agent", at: new Date() } },
    });
    eventEmitter.emit("message", { leadId: String(lead._id) });
    void notifyOwnerOfInboundCall({
      agentId, lead, channel: "call",
      reason: `${lead.fullName || "Someone"} is calling${viaOwn ? ` your number +${viaOwn}` : ""} - the AI is answering now.`,
    });
  }
  return streamXml(call, token, cfg, baseUrl);
}

function streamXml(call: ICall, token: string, cfg: VoiceConfig, baseUrl: string): string {
  const q = `callId=${call._id}&token=${token}`;
  const maxDurationSec = cfg.maxDurationMin * 60;
  return buildPlivoStreamXml({
    streamUrl: `${baseUrl.replace(/^http/, "ws")}/ws/plivo?${q}`,
    maxDurationSec,
    recordCallbackUrl: cfg.recordCalls ? `${baseUrl}/api/calls/plivo-status?${q}&event=record` : undefined,
  });
}

/** Plivo hang-up URL for incoming calls (app-level, so found by CallUUID). */
export async function endInboundCall(p: InboundParams): Promise<void> {
  if (!verifyInboundKey(p.agentId, p.key) || !p.CallUUID) return;
  const call = await Call.findOne({ callUuid: p.CallUUID, direction: "inbound" });
  if (!call) return;
  // Only calls of this workspace or its siblings sharing the number.
  const home = await Agent.findById(p.agentId).select("organizationId").lean();
  const owner = await Agent.findById(call.agentId).select("organizationId").lean();
  const sameBusiness = String(call.agentId) === String(p.agentId)
    || (!!home?.organizationId && String(home.organizationId) === String(owner?.organizationId));
  if (!sameBusiness) return;
  if (!call.active) return;
  await markCallEnded(call, p as Record<string, string>);
}
