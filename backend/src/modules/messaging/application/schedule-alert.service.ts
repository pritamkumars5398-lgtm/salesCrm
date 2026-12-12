import { Agent } from "@/infrastructure/db/models/Agent";
import { friendlyErrorLine, friendlyRunDetail } from "@/shared/lib/friendly-error";
import { getEmailConfig, sendEmail } from "@/infrastructure/providers/email.provider";
import { getSettingsMap } from "@/modules/settings/application/settings.service";
import { ownerLoginEmail, parseAlertEmails } from "@/modules/messaging/application/owner-alert.service";

/**
 * "Schedule started" / "Schedule finished" emails to the owner.
 * Recipients: "Send alerts to" (ownerAlertEmail), else the organization owner's login.
 * On by default; turn off with the setting ownerScheduleAlerts = "Off".
 */

export const SCHEDULE_ACTION_LABEL: Record<string, string> = {
  call_leads: "Call leads",
  start_outreach: "Start outreach",
  sync_apify: "Sync lead sources (no contact)",
  sync_and_contact: "Sync, then contact new leads",
  send_report: "Send report",
  pause_agent: "Pause agent",
  resume_agent: "Resume agent",
};

export interface ScheduleRunLeadLine {
  name: string;
  contact?: string;
  state: string;
  what?: string;
  error?: string;
}

export interface ScheduleRunAlert {
  agentId: string;
  jobName: string;
  action: string;
  trigger: "schedule" | "manual";
  phase: "start" | "finish";
  /** finish only */
  status?: "done" | "failed" | "stopped";
  detail?: string;
  leads?: ScheduleRunLeadLine[];
  startedAt: Date;
  finishedAt?: Date;
}

export async function scheduleAlertRecipients(agentId: string): Promise<string[]> {
  const m = await getSettingsMap(agentId, ["ownerAlertEmail", "ownerScheduleAlerts"]);
  if (m.ownerScheduleAlerts === "Off") return [];
  const listed = parseAlertEmails(m.ownerAlertEmail);
  if (listed.length) return listed;
  const owner = await ownerLoginEmail(agentId);
  return owner ? [owner] : [];
}

const STATE_WORD: Record<string, string> = {
  contacted: "Dialled / sent",
  not_reached: "Not reached",
  failed: "Failed",
  skipped: "Skipped",
  queued: "Not done yet",
  working: "In progress",
};

function fmtTime(d: Date): string {
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: process.env.CALL_TIMEZONE || "Asia/Kolkata" }).format(d);
}

export async function buildScheduleRunEmail(a: ScheduleRunAlert): Promise<{ subject: string; body: string }> {
  const [{ brandName }, agent] = await Promise.all([
    getSettingsMap(a.agentId, ["brandName"]),
    Agent.findById(a.agentId).select("name").lean(),
  ]);
  const business = brandName || agent?.name || "your workspace";
  const what = SCHEDULE_ACTION_LABEL[a.action] ?? a.action.replace(/_/g, " ");
  const how = a.trigger === "manual" ? "started by hand (Run)" : "started by its schedule";
  const appUrl = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || process.env.PUBLIC_APP_URL || "").replace(/\/$/, "");
  const link = appUrl ? `\nSee it live: ${appUrl}/crons/${a.agentId}` : "";

  if (a.phase === "start") {
    return {
      subject: `▶️ Schedule started: ${a.jobName} - ${business}`,
      body: [
        `Your schedule "${a.jobName}" (${what}) has started, ${how}.`,
        `Started: ${fmtTime(a.startedAt)}`,
        "",
        "It checks everything first. If calls can't work (voice service, phone line, credits, calling hours), it stops and tells you why.",
        "You'll get another email when it finishes.",
        link,
        "",
        `- Your AI sales assistant for ${business}`,
      ].join("\n"),
    };
  }

  const head =
    a.status === "stopped" ? "⛔ Schedule stopped"
    : a.status === "failed" ? "❌ Schedule failed"
    : "✅ Schedule finished";
  const mins = a.finishedAt ? Math.max(0, Math.round((a.finishedAt.getTime() - a.startedAt.getTime()) / 1000)) : 0;
  const took = mins >= 60 ? `${Math.floor(mins / 60)} min ${mins % 60} s` : `${mins} s`;
  const leads = a.leads ?? [];
  const counts = leads.reduce<Record<string, number>>((acc, l) => ((acc[l.state] = (acc[l.state] ?? 0) + 1), acc), {});
  const countLine = Object.entries(counts).map(([s, n]) => `${n} ${STATE_WORD[s] ?? s}`).join(" · ");
  const rows = leads.slice(0, 50).map((l) => {
    const extra = [l.what, l.error ? friendlyErrorLine(l.error, { isAdmin: false }) : ""].filter(Boolean).join(" - ");
    return `• ${l.name}${l.contact ? ` (${l.contact})` : ""}: ${STATE_WORD[l.state] ?? l.state}${extra ? ` - ${extra}` : ""}`;
  });

  return {
    subject: `${head}: ${a.jobName} - ${business}`,
    body: [
      `${head}: "${a.jobName}" (${what}), ${how}.`,
      `Started ${fmtTime(a.startedAt)}${a.finishedAt ? `, took ${took}` : ""}.`,
      "",
      `What it did: ${friendlyRunDetail(a.detail) || "-"}`,
      ...(a.detail && friendlyRunDetail(a.detail) !== a.detail ? [`Technical details (for support): ${a.detail}`] : []),
      countLine ? `\nLeads: ${countLine}` : "",
      rows.length ? `\n${rows.join("\n")}` : "",
      leads.length > 50 ? `…and ${leads.length - 50} more` : "",
      leads.some((l) => l.state === "contacted") ? "\nCall results (answered / busy / no answer) keep updating in Run history after the call ends." : "",
      link,
      "",
      `- Your AI sales assistant for ${business}`,
    ].filter((l, i, arr) => !(l === "" && arr[i - 1] === "")).join("\n"),
  };
}

/** Never throws: an email problem must not break the run. */
export async function notifyScheduleRun(a: ScheduleRunAlert): Promise<void> {
  try {
    const to = await scheduleAlertRecipients(a.agentId);
    if (!to.length) return;
    const cfg = await getEmailConfig(a.agentId);
    if (!cfg) {
      console.warn(`[Schedule alert] Email isn't set up for workspace ${a.agentId}; skipped.`);
      return;
    }
    const mail = await buildScheduleRunEmail(a);
    for (const addr of to) await sendEmail(cfg, addr, mail.subject, mail.body);
  } catch (err) {
    console.error("[Schedule alert] failed:", err instanceof Error ? err.message : err);
  }
}
