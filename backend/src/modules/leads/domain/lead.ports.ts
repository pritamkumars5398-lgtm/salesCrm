/**
 * Everything the lead use cases need from outside. infrastructure/ implements
 * these; tests can pass in-memory fakes.
 */
import type { MemberRole } from "@/infrastructure/db/models/Membership";
import type { LeadFieldDef } from "@/shared/lib/lead-fields";
import type { SessionUser } from "@/shared/auth/access";
import type { HistoryEntry, LeadView } from "./lead";
import type { LeadFacets, LeadSearchCriteria, LeadSort } from "./lead-search";

/** A resolved search. Opaque to the application layer (it's a DB filter inside). */
export interface LeadScope { readonly __brand: "LeadScope" }

/** A reference to a manual group, as returned by `cleanGroupIds`. Opaque here. */
export type GroupRef = unknown;

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

export interface LeadChanges {
  set?: Record<string, unknown>;
  unset?: string[];
  pushHistory?: HistoryEntry[];
  pushNote?: { text: string; author: string; createdAt: Date };
}

export class LeadValidationError extends Error {}

export interface LeadRepository {
  /** null when criteria.groupId names a group that isn't in the workspace */
  scope(criteria: LeadSearchCriteria): Promise<LeadScope | null>;
  findAll(scope: LeadScope, sort: LeadSort): Promise<LeadView[]>;
  findPage(scope: LeadScope, sort: LeadSort, page: number, limit: number): Promise<{ leads: LeadView[]; total: number }>;
  facets(scope: LeadScope): Promise<LeadFacets>;
  jobTitles(agentId: string, trashed: boolean): Promise<string[]>;

  /** Throws LeadValidationError when the document is invalid. */
  create(input: Record<string, unknown>): Promise<LeadView>;
  insertMany(rows: Record<string, unknown>[]): Promise<LeadView[]>;
  /** Loads, applies and saves (so model hooks and validation run). Throws LeadValidationError. */
  applyChanges(leadId: string, changes: LeadChanges): Promise<LeadView>;
  touchRecent(leadId: string): Promise<LeadView | null>;

  /** Ids + trash state of the workspace's leads with these ids, or of contact-less leads when ids is null. */
  findDeletionTargets(agentId: string, ids: string[] | null): Promise<{ id: string; trashed: boolean }[]>;
  /** Deletes the leads and their conversations and activity. */
  purge(ids: string[]): Promise<number>;
  moveToTrash(ids: string[]): Promise<void>;
  /** Restores only leads currently in Trash; returns how many. */
  restoreFromTrash(agentId: string, ids: string[]): Promise<number>;

  bulkUpdate(agentId: string, ids: string[], change: {
    addTags?: string[]; removeTags?: string[]; addGroupIds?: GroupRef[]; removeGroupIds?: GroupRef[];
  }): Promise<number>;
}

/** Lead fields, tags and manual groups - rules owned by the lead-fields/groups area. */
export interface LeadAttributesPort {
  fieldDefs(agentId: string): Promise<LeadFieldDef[]>;
  prepareNew(agentId: string, input: Record<string, unknown>, defs: LeadFieldDef[]): Promise<Result<Record<string, unknown>>>;
  mergeCustomFields(defs: LeadFieldDef[], current: Record<string, unknown>, patch: unknown): Result<Record<string, unknown>>;
  cleanTags(raw: unknown): Result<string[]>;
  cleanGroupIds(agentId: string, raw: unknown): Promise<Result<GroupRef[]>>;
  groupsForLead(agentId: string, leadId: string): Promise<{ _id: string; name: string; color: string; kind: string }[]>;
}

export interface LeadAccessPort {
  workspace(user: SessionUser, agentId: unknown, minRole?: MemberRole): Promise<{ agentId: string }>;
  lead(user: SessionUser, leadId: unknown, minRole?: MemberRole): Promise<{ agentId: string; lead: LeadView }>;
}

/** Side effects on other parts of the workspace. */
export interface WorkspacePort {
  adjustLeadCount(agentId: string, delta: number): Promise<void>;
  canImportLeads(agentId: string, count: number): Promise<boolean>;
  recordLeadsImported(agentId: string, count: number): Promise<void>;
  /** leads an outreach run would pick up right now (same predicate as the run) */
  countOutreachEligible(agentId: string, groupId: string | null): Promise<number>;
  sequenceExists(agentId: string, sequenceId: string): Promise<boolean>;
  logActivity(entry: { agentId: unknown; leadId: unknown; leadName?: string; channel: string; event: string }): Promise<void>;
  callsForLead(agentId: string, leadId: string): Promise<unknown[]>;
}
