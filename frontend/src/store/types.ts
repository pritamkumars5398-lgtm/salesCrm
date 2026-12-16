export type Page = "dashboard" | "leads" | "sequence" | "crm" | "calendar" | "activity" | "settings" | "crons" | "profile" | "plans" | "superadmin" | "voice" | "inbox" | "voice-inbox";
export type Channel = "email" | "whatsapp" | "sms" | "call";
export type LeadStatus = "new" | "in_outreach" | "replied" | "meeting_booked" | "closed";

export type MemberRole = "owner" | "admin" | "member";

/** A workspace - one business line of an organization. */
export interface Agent {
  _id: string;
  name: string;
  status: "active" | "inactive";
  leadCount: number;
  userEmail?: string;
  organizationId?: string;
  organizationName?: string;
  businessTemplate?: string;
  /** the signed-in user's role in this workspace's organization */
  role?: MemberRole;
}

export interface OrganizationSummary {
  _id: string;
  name: string;
  role: MemberRole;
  plan: string;
}

export interface LeadNote {
  _id?: string;
  text: string;
  author: string;
  createdAt: string;
}

export interface LeadHistory {
  field: string;
  from: string;
  to: string;
  by: string;
  at: string;
  note?: string;
}

export interface Lead {
  _id: string;
  agentId: string;
  firstName: string;
  lastName: string;
  fullName: string;
  jobTitle: string;
  company: string;
  email: string;
  phone: string;
  source: string;
  llmProvider?: string;
  channels: Channel[];
  status: LeadStatus;
  pipelineStage: string;
  agentEnabled: boolean;
  outreachStatus?: "none" | "pending" | "sending" | "sent" | "failed";
  lastOutreachError?: string;
  lastContactedAt?: string;
  outreachAttempts?: number;
  website?: string;
  location?: string;
  notes?: LeadNote[];
  history?: LeadHistory[];
  deletedAt?: string | null;
  recentAccessedAt?: string | null;
  customFields?: Record<string, unknown>;
  tags?: string[];
  groupIds?: string[];
  createdAt: string;
  updatedAt?: string;
}

export interface Message {
  role: "agent" | "lead";
  content: string;
  timestamp: string;
  meta?: Record<string, unknown>;
}

export type CallStatus =
  | "queued" | "ringing" | "in_progress"
  | "completed" | "no_answer" | "busy" | "failed" | "canceled" | "voicemail" | "logged";

export interface CallRecord {
  _id: string;
  leadId?: string | null;
  mode: "ai" | "manual";
  to: string;
  from?: string;
  status: CallStatus;
  active: boolean;
  answeredAt?: string;
  endedAt?: string;
  durationSec?: number;
  hangupCause?: string;
  recordingUrl?: string;
  transcript: { role: "agent" | "lead"; content: string; timestamp: string }[];
  summary?: string;
  sentiment?: "positive" | "neutral" | "negative";
  outcome?: string;
  error?: string;
  endedByUser?: boolean;
  whatsappSentAt?: string | null;
  whatsappError?: string;
  emailSentAt?: string | null;
  emailError?: string;
  createdAt: string;
}

export interface Conversation {
  _id: string;
  leadId: string;
  channel: Channel;
  messages: Message[];
}

export interface CronJob {
  _id: string;
  agentId: string;
  name: string;
  cronExpression: string;
  action: string;
  /** Leads to contact/call each run (outreach, scrape+outreach, call_leads). */
  batchSize?: number;
  enabled: boolean;
  lastRunAt?: string;
  nextRunAt?: string;
  runCount: number;
  createdAt: string;
  updatedAt?: string;
}

export interface Activity {
  _id: string;
  agentId: string;
  leadId: string;
  leadName: string;
  channel: string;
  event: string;
  detail?: string;
  createdAt: string;
}

export interface Meeting {
  _id: string;
  agentId: string;
  leadId: string;
  leadName: string;
  company: string;
  title: string;
  scheduledAt: string;
  durationMinutes: number;
  platform: string;
  status: "confirmed" | "pending" | "cancelled";
}

export interface DrawerState {
  open: boolean;
  lead: Lead | null;
  channel: Channel;
}

export interface DashboardStats {
  totalLeads: number;
  inOutreach: number;
  replied: number;
  meetingsThisWeek: number;
}
