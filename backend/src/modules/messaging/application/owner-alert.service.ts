import { Types } from "mongoose";
import { Activity } from "@/infrastructure/db/models/Activity";
import { Agent } from "@/infrastructure/db/models/Agent";
import { Membership } from "@/infrastructure/db/models/Membership";
import { User } from "@/infrastructure/db/models/User";
import { getEmailConfig, sendEmail } from "@/infrastructure/providers/email.provider";
import { getSettingsMap } from "@/modules/settings/application/settings.service";

/**
 * Owner alert emails for the business.
 *
 * Recipients come from "Send alerts to" in Business settings (comma-separated),
 * else the organization owner's login email. Each alert type has its own On/Off
 * setting. Interest / meeting stay once-per-lead-per-day; other types use their
 * own activity event so they don't block each other.
 */

export type OwnerAlertType = "interest" | "meeting" | "reply" | "missed_call" | "not_interested" | "inbound_call";

const ALERT_SETTING: Record<OwnerAlertType, string> = {
  interest: "ownerInterestAlerts",
  meeting: "ownerMeetingAlerts",
  reply: "ownerReplyAlerts",
  missed_call: "ownerMissedCallAlerts",
  not_interested: "ownerNotInterestedAlerts",
  inbound_call: "ownerInboundCallAlerts",
};

/** Unset = On for interest & meeting (legacy); Off for newer types. */
const DEFAULT_ON: Record<OwnerAlertType, boolean> = {
  interest: true,
  meeting: true,
  reply: false,
  missed_call: false,
  not_interested: false,
  inbound_call: true,
};

const ALERT_EVENT: Record<OwnerAlertType, string> = {
  interest: "Owner alerted: lead interested",
  meeting: "Owner alerted: meeting booked",
  reply: "Owner alerted: lead replied",
  missed_call: "Owner alerted: missed call",
  not_interested: "Owner alerted: not interested",
  inbound_call: "Owner alerted: incoming call",
};

const ONCE_PER_MS = 24 * 60 * 60 * 1000;

export interface OwnerAlert {
  agentId: string;
  type: OwnerAlertType;
  lead: { _id: Types.ObjectId | string; fullName?: string; company?: string; phone?: string; email?: string };
  channel: "call" | "whatsapp" | "email" | "sms" | "system";
  /** one line: why we're alerting */
  reason: string;
  /** what the lead said, or a short note */
  said?: string;
}

/** @deprecated use OwnerAlert — kept so existing call sites keep compiling during rollout */
export type InterestAlert = Omit<OwnerAlert, "type"> & { type?: "interest" };

const CHANNEL_NAME: Record<OwnerAlert["channel"], string> = {
  call: "a phone call",
  whatsapp: "WhatsApp",
  email: "email",
  sms: "SMS",
  system: "the app",
};

const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

export async function ownerLoginEmail(agentId: string): Promise<string> {
  const agent = await Agent.findById(agentId).select("organizationId").lean();
  if (!agent?.organizationId) return "";
  const owner = await Membership.findOne({ organizationId: agent.organizationId, role: "owner" }).select("userId").lean();
  if (!owner) return "";
  const user = await User.findById(owner.userId).select("email").lean();
  return user?.email || "";
}

export function parseAlertEmails(raw: string | undefined): string[] {
  return [...new Set((raw || "").split(/[,;\s]+/).map((s) => s.trim()).filter(isEmail))].slice(0, 10);
}

function alertEnabled(map: Record<string, string>, type: OwnerAlertType): boolean {
  const v = map[ALERT_SETTING[type]];
  if (v === "Off") return false;
  if (v === "On") return true;
  return DEFAULT_ON[type];
}

/** Who gets alerts of this type, or [] when off / nobody to send to. */
export async function alertRecipients(agentId: string, type: OwnerAlertType = "interest"): Promise<string[]> {
  const keys = ["ownerAlertEmail", ALERT_SETTING[type]];
  const m = await getSettingsMap(agentId, keys);
  if (!alertEnabled(m, type)) return [];
  const listed = parseAlertEmails(m.ownerAlertEmail);
  if (listed.length) return listed;
  const fallback = await ownerLoginEmail(agentId);
  return fallback ? [fallback] : [];
}

/** @deprecated use alertRecipients */
export async function interestAlertRecipients(agentId: string): Promise<string[]> {
  return alertRecipients(agentId, "interest");
}

async function buildAlertEmail(agentId: string, a: Omit<OwnerAlert, "agentId">) {
  const [{ brandName }, agent] = await Promise.all([
    getSettingsMap(agentId, ["brandName"]),
    Agent.findById(agentId).select("name").lean(),
  ]);
  const business = brandName || agent?.name || "your business";
  const name = a.lead.fullName || "A lead";
  const appUrl = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || process.env.PUBLIC_APP_URL || "").replace(/\/$/, "");
  const via = a.channel === "system" ? "" : ` on ${CHANNEL_NAME[a.channel]}`;

  const headlines: Record<OwnerAlertType, string> = {
    interest: `Good news - ${name}${a.lead.company ? ` (${a.lead.company})` : ""} looks interested${via}.`,
    meeting: `${name}${a.lead.company ? ` (${a.lead.company})` : ""} booked a meeting${via}.`,
    reply: `${name}${a.lead.company ? ` (${a.lead.company})` : ""} replied${via}.`,
    missed_call: `${name}${a.lead.company ? ` (${a.lead.company})` : ""} didn't answer your call.`,
    not_interested: `${name}${a.lead.company ? ` (${a.lead.company})` : ""} said they're not interested${via}.`,
    inbound_call: `${name}${a.lead.company ? ` (${a.lead.company})` : ""} called your business number.`,
  };

  const subjects: Record<OwnerAlertType, string> = {
    interest: `🔥 ${name} is interested - ${business}`,
    meeting: `📅 ${name} booked a meeting - ${business}`,
    reply: `💬 ${name} replied - ${business}`,
    missed_call: `📞 Missed call: ${name} - ${business}`,
    not_interested: `🚫 ${name} not interested - ${business}`,
    inbound_call: `📞 Incoming call: ${name} - ${business}`,
  };

  const closings: Record<OwnerAlertType, string> = {
    interest: "Reach out soon while they're warm.",
    meeting: "Review the booking and prepare for the meeting.",
    reply: "Jump in if you want to take over the conversation.",
    missed_call: "Try again later, or follow up on WhatsApp / email.",
    not_interested: "No action needed — logged so your team knows.",
    inbound_call: "Open the lead to hear the call, or call them back.",
  };

  const lines = [
    headlines[a.type],
    "",
    `Why: ${a.reason}`,
    a.said ? `\nWhat they said:\n"${a.said.slice(0, 600)}"` : "",
    "",
    a.lead.phone ? `Phone: ${a.lead.phone}` : "",
    a.lead.email ? `Email: ${a.lead.email}` : "",
    "",
    closings[a.type],
    appUrl ? `\nOpen your leads: ${appUrl}/leads/${agentId}` : "",
    "",
    `- Your AI sales assistant for ${business}`,
  ].filter((l, i, arr) => !(l === "" && arr[i - 1] === ""));

  return {
    subject: subjects[a.type],
    body: lines.join("\n"),
    name,
    business,
  };
}

/** Who should get a test alert (ignores On/Off so you can verify delivery). */
export async function interestAlertTestRecipients(agentId: string): Promise<string[]> {
  const m = await getSettingsMap(agentId, ["ownerAlertEmail"]);
  const listed = parseAlertEmails(m.ownerAlertEmail);
  if (listed.length) return listed;
  const fallback = await ownerLoginEmail(agentId);
  return fallback ? [fallback] : [];
}

/**
 * Send a sample "lead is interested" email so the owner can confirm alerts work.
 * Does not write Activity / does not count toward the once-per-day limit.
 */
export async function sendTestInterestAlert(agentId: string): Promise<{ ok: true; to: string[] } | { ok: false; error: string }> {
  const to = await interestAlertTestRecipients(agentId);
  if (!to.length) {
    return { ok: false, error: "No alert email set. Add one under \"Send alerts to\", or make sure your login email is available." };
  }
  const cfg = await getEmailConfig(agentId);
  if (!cfg) {
    return { ok: false, error: "Email isn't set up for this workspace yet. Ask your admin to connect email in Channels." };
  }

  const mail = await buildAlertEmail(agentId, {
    type: "interest",
    lead: {
      _id: "test",
      fullName: "Test Lead (sample)",
      company: "Acme Demo Co",
      phone: "+91 98765 43210",
      email: "test.lead@example.com",
    },
    channel: "call",
    reason: "This is a test alert from Settings — no real lead was interested.",
    said: "Looks interesting — can you send me more details?",
  });

  for (const addr of to) await sendEmail(cfg, addr, `[TEST] ${mail.subject}`, mail.body);
  return { ok: true, to };
}

/** Never throws - an alert failing must not break a reply or a call. */
export async function notifyOwner(a: OwnerAlert): Promise<void> {
  try {
    const leadId = new Types.ObjectId(String(a.lead._id));
    const event = ALERT_EVENT[a.type];
    const recent = await Activity.findOne({
      agentId: a.agentId,
      leadId,
      event,
      createdAt: { $gte: new Date(Date.now() - ONCE_PER_MS) },
    }).select("_id").lean();
    if (recent) {
      console.info(`[Owner alert] skipped (already alerted today) type=${a.type} agent=${a.agentId} lead=${leadId}`);
      return;
    }

    const to = await alertRecipients(a.agentId, a.type);
    if (!to.length) {
      console.warn(`[Owner alert] skipped (no recipients / alerts Off) type=${a.type} agent=${a.agentId}`);
      return;
    }
    const cfg = await getEmailConfig(a.agentId);
    if (!cfg) {
      console.warn(`[Owner alert] Email isn't set up for workspace ${a.agentId}; skipped.`);
      return;
    }

    const mail = await buildAlertEmail(a.agentId, a);
    for (const addr of to) await sendEmail(cfg, addr, mail.subject, mail.body);
    console.info(`[Owner alert] sent type=${a.type} to ${to.join(", ")} agent=${a.agentId} lead=${leadId} reason=${a.reason}`);

    await Activity.create({
      agentId: a.agentId,
      leadId,
      leadName: mail.name,
      channel: a.channel === "call" ? "call" : a.channel === "system" ? "system" : a.channel,
      event,
      detail: `Emailed ${to.join(", ")} - ${a.reason}`.slice(0, 2000),
    });
  } catch (err) {
    console.error("[Owner alert] failed:", err instanceof Error ? err.message : err);
  }
}

/** Convenience: interest alert (existing call sites). */
export async function notifyOwnerOfInterest(a: InterestAlert): Promise<void> {
  await notifyOwner({ ...a, type: "interest" });
}

export async function notifyOwnerOfMeeting(a: Omit<OwnerAlert, "type">): Promise<void> {
  await notifyOwner({ ...a, type: "meeting" });
}

export async function notifyOwnerOfReply(a: Omit<OwnerAlert, "type">): Promise<void> {
  await notifyOwner({ ...a, type: "reply" });
}

export async function notifyOwnerOfMissedCall(a: Omit<OwnerAlert, "type">): Promise<void> {
  await notifyOwner({ ...a, type: "missed_call", channel: "call" });
}

export async function notifyOwnerOfNotInterested(a: Omit<OwnerAlert, "type">): Promise<void> {
  await notifyOwner({ ...a, type: "not_interested" });
}

/**
 * Incoming-call alert: every call matters (a lead ringing back twice is two
 * alerts), so no once-a-day limit. Never throws.
 */
export async function notifyOwnerOfInboundCall(a: Omit<OwnerAlert, "type">): Promise<void> {
  try {
    const to = await alertRecipients(a.agentId, "inbound_call");
    if (!to.length) return;
    const cfg = await getEmailConfig(a.agentId);
    if (!cfg) return;
    const mail = await buildAlertEmail(a.agentId, { ...a, type: "inbound_call" });
    for (const addr of to) await sendEmail(cfg, addr, mail.subject, mail.body);
    await Activity.create({
      agentId: a.agentId,
      leadId: new Types.ObjectId(String(a.lead._id)),
      leadName: mail.name,
      channel: "call",
      event: ALERT_EVENT.inbound_call,
      detail: `Emailed ${to.join(", ")} - ${a.reason}`.slice(0, 2000),
    });
  } catch (err) {
    console.error("[Owner alert] inbound call alert failed:", err instanceof Error ? err.message : err);
  }
}
