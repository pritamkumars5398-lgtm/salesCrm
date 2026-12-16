/**
 * Email + inbox alerts for platform superadmins when someone submits
 * Contact Us or Request access. Uses platform SMTP (.env) and SUPERADMIN_EMAILS.
 */
import { ContactMessage } from "@/infrastructure/db/models/ContactMessage";
import { sendEmail, type EmailConfig } from "@/infrastructure/providers/email.provider";
import { env } from "@/config/env";

const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

/** Platform SMTP from .env only (no per-workspace settings). */
export function getPlatformEmailConfig(): EmailConfig | null {
  const user = (process.env.SMTP_USER || "").trim();
  const pass = (process.env.SMTP_PASS || "").trim();
  if (!user || !pass) return null;

  const fromRaw = (process.env.SMTP_FROM || user).trim();
  const fromAddress = fromRaw.includes("<")
    ? (fromRaw.match(/<([^>]+)>/)?.[1] || user).trim()
    : fromRaw;

  return {
    provider: "SMTP",
    apiKey: "",
    smtpHost: process.env.SMTP_HOST || "smtp.gmail.com",
    smtpPort: parseInt(process.env.SMTP_PORT || "587", 10),
    smtpUser: user,
    smtpPass: pass,
    fromName: process.env.SMTP_FROM_NAME || "SalesOS",
    fromAddress,
  };
}

/** Superadmins + optional ADMIN_ALERT_EMAILS + SMTP mailbox (so alerts aren't lost). */
export function platformAlertRecipients(): string[] {
  const extra = (process.env.ADMIN_ALERT_EMAILS || "")
    .split(/[,;\s]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(isEmail);

  const smtpUser = (process.env.SMTP_USER || "").trim().toLowerCase();
  const smtpFallback = isEmail(smtpUser) ? [smtpUser] : [];

  return [...new Set([...env.superadminEmails, ...extra, ...smtpFallback])].filter(isEmail).slice(0, 20);
}

async function sendToAdmins(subject: string, body: string): Promise<void> {
  const to = platformAlertRecipients();
  if (!to.length) {
    console.warn("[platform-alert] no admin recipients configured");
    return;
  }

  const cfg = getPlatformEmailConfig();
  if (!cfg) {
    console.warn("[platform-alert] SMTP not configured — admin email skipped:", subject);
    return;
  }

  await Promise.allSettled(to.map((addr) => sendEmail(cfg, addr, subject, body)));
}

export interface ContactAlertInput {
  name: string;
  email: string;
  phone?: string;
  company?: string;
  subject?: string;
  message: string;
  source?: string;
}

/** Fire-and-forget email after Contact Us is saved. */
export async function notifyAdminsOfContact(input: ContactAlertInput): Promise<void> {
  const subject = `[Contact Us] ${input.subject || "General"} — ${input.name}`;
  const body = [
    "New Contact Us message landed in the admin inbox.",
    "",
    `Name: ${input.name}`,
    `Email: ${input.email}`,
    input.phone ? `Phone: ${input.phone}` : null,
    input.company ? `Company: ${input.company}` : null,
    `Subject: ${input.subject || "General"}`,
    `Source: ${input.source || "landing"}`,
    "",
    "Message:",
    input.message,
    "",
    "Open Admin → Contact Us to reply or mark done.",
  ]
    .filter((line) => line != null)
    .join("\n");

  await sendToAdmins(subject, body);
}

export interface AccessRequestAlertInput {
  name: string;
  email: string;
  phone?: string;
  businessName?: string;
  businessWebsite?: string;
  businessServices?: string;
  docLink?: string;
  customPrompt?: string;
  requestId?: string;
}

/**
 * Mirror Request access into the Contact Us inbox and email superadmins.
 * Inbox row keeps one place for admins to see every inbound lead.
 */
export async function notifyAdminsOfAccessRequest(input: AccessRequestAlertInput): Promise<void> {
  const messageParts = [
    "Someone requested access / setup.",
    input.businessName ? `Business: ${input.businessName}` : null,
    input.businessWebsite ? `Website: ${input.businessWebsite}` : null,
    input.businessServices ? `Services: ${input.businessServices}` : null,
    input.docLink ? `Doc: ${input.docLink}` : null,
    input.customPrompt ? `Notes / prompt:\n${input.customPrompt}` : null,
    input.requestId ? `Request id: ${input.requestId}` : null,
  ].filter(Boolean);

  const message = messageParts.join("\n\n") || "Access / setup request submitted.";

  try {
    await ContactMessage.create({
      name: (input.name || "Unknown").slice(0, 120),
      email: (input.email || "").slice(0, 200).toLowerCase(),
      phone: (input.phone || "").slice(0, 40),
      company: (input.businessName || "").slice(0, 160),
      subject: "Request access",
      message: message.slice(0, 4000),
      status: "new",
      source: "request-access",
    });
  } catch (err) {
    console.error("[platform-alert] failed to save access request to Contact inbox", err);
  }

  const subject = `[Request access] ${input.businessName || input.name} — ${input.email}`;
  const body = [
    "New access / setup request.",
    "",
    `Name: ${input.name}`,
    `Email: ${input.email}`,
    input.phone ? `Phone: ${input.phone}` : null,
    input.businessName ? `Business: ${input.businessName}` : null,
    input.businessWebsite ? `Website: ${input.businessWebsite}` : null,
    input.businessServices ? `Services: ${input.businessServices}` : null,
    input.docLink ? `Doc: ${input.docLink}` : null,
    input.customPrompt ? `\nNotes:\n${input.customPrompt}` : null,
    input.requestId ? `\nRequest id: ${input.requestId}` : null,
    "",
    "Also saved under Admin → Contact Us (source: request-access).",
  ]
    .filter((line) => line != null)
    .join("\n");

  await sendToAdmins(subject, body);
}
