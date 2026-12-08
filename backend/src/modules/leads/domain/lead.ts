/**
 * Lead domain: the types and rules that don't depend on storage or HTTP.
 */

export const LEAD_STATUSES = ["new", "in_outreach", "replied", "meeting_booked", "closed"] as const;
export const PIPELINE_STAGES = ["new", "contacted", "replied", "qualified", "closed"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
export type PipelineStage = (typeof PIPELINE_STAGES)[number];

export const MAX_IMPORT_ROWS = 5000;
export const MAX_BULK_IDS = 2000;
export const MAX_NOTE_LENGTH = 5000;

/** A lead as stored, in plain-object form. Sent to the client as-is. */
export type LeadView = Record<string, unknown> & {
  _id: unknown;
  agentId: unknown;
  fullName?: string;
  deletedAt?: Date | null;
  customFields?: Record<string, unknown>;
};

export interface HistoryEntry {
  field: string;
  from: string;
  to: string;
  by: string;
  at: Date;
  note?: string;
}

/** Status and pipeline stage move together; setting one implies the other. */
const STAGE_FOR_STATUS: Record<LeadStatus, PipelineStage> = {
  new: "new",
  in_outreach: "contacted",
  replied: "replied",
  meeting_booked: "qualified",
  closed: "closed",
};
const STATUS_FOR_STAGE: Record<PipelineStage, LeadStatus> = {
  new: "new",
  contacted: "in_outreach",
  replied: "replied",
  qualified: "meeting_booked",
  closed: "closed",
};

export function isLeadStatus(v: unknown): v is LeadStatus {
  return (LEAD_STATUSES as readonly unknown[]).includes(v);
}
export function isPipelineStage(v: unknown): v is PipelineStage {
  return (PIPELINE_STAGES as readonly unknown[]).includes(v);
}

export function syncStatusAndStage(status?: LeadStatus, stage?: PipelineStage): { status?: LeadStatus; pipelineStage?: PipelineStage } {
  if (stage && !status) return { status: STATUS_FOR_STAGE[stage], pipelineStage: stage };
  if (status && !stage) return { status, pipelineStage: STAGE_FOR_STATUS[status] };
  return { status, pipelineStage: stage };
}

/** Plain fields a user may edit. Anything else (agentId, deletedAt, history…) is ignored. */
export const EDITABLE_FIELDS = [
  "firstName", "lastName", "jobTitle", "company", "email", "phone", "website", "location", "source", "agentEnabled", "channels",
] as const;

/** Fields whose changes are written to the lead's history. */
export const TRACKED_FIELDS = ["status", "pipelineStage", "firstName", "lastName", "jobTitle", "company", "email", "phone", "agentEnabled"];

/** Fields a client may never set on create - the server manages them. */
const SERVER_MANAGED = [
  "_id", "agentId", "deletedAt", "history", "notes", "outreachStatus", "outreachAttempts",
  "lastContactedAt", "lastOutreachError", "recentAccessedAt", "createdAt", "updatedAt",
];

export function stripServerManaged(input: Record<string, unknown>): Record<string, unknown> {
  const copy = { ...input };
  for (const key of SERVER_MANAGED) delete copy[key];
  return copy;
}

/** History entries for every tracked field whose value actually changes. */
export function diffTrackedFields(
  current: Record<string, unknown>,
  patch: Record<string, unknown>,
  by: string,
  note?: string,
): HistoryEntry[] {
  const entries: HistoryEntry[] = [];
  for (const key of TRACKED_FIELDS) {
    if (patch[key] === undefined) continue;
    if (String(patch[key]) === String(current[key] ?? "")) continue;
    entries.push({ field: key, from: String(current[key] ?? "-"), to: String(patch[key]), by, at: new Date(), note });
  }
  return entries;
}

/** Defaults applied to every imported row. */
export function normalizeImportedLead(row: Record<string, unknown>): Record<string, unknown> {
  const firstName = String(row.firstName ?? "").trim() || "Unknown";
  const lastName = String(row.lastName ?? "").trim();
  return {
    ...row,
    firstName,
    lastName,
    fullName: row.fullName || `${firstName} ${lastName}`.trim(),
    pipelineStage: row.pipelineStage || "new",
    status: row.status || "new",
    channels: row.channels || [],
  };
}
