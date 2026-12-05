/**
 * Lead use cases. Talks to storage and other areas only through the ports in
 * domain/lead.ports.ts — no Express, no Mongoose.
 */
import { formatFieldValue } from "@/shared/lib/lead-fields";
import type { SessionUser } from "@/shared/auth/access";
import { BadRequestError, ForbiddenError, NotFoundError } from "@/shared/errors/app-error";
import {
  EDITABLE_FIELDS, MAX_BULK_IDS, MAX_IMPORT_ROWS, MAX_NOTE_LENGTH,
  diffTrackedFields, isLeadStatus, isPipelineStage, normalizeImportedLead, stripServerManaged, syncStatusAndStage,
  type HistoryEntry, type LeadView,
} from "../domain/lead";
import type { LeadSearchCriteria, LeadSort } from "../domain/lead-search";
import {
  LeadValidationError,
  type GroupRef, type LeadAccessPort, type LeadAttributesPort, type LeadChanges, type LeadRepository, type Result, type WorkspacePort,
} from "../domain/lead.ports";

function unwrap<T>(result: Result<T>, prefix = ""): T {
  if (!result.ok) throw new BadRequestError(prefix + result.error);
  return result.value;
}

async function asBadRequest<T>(work: Promise<T>, fallback: string): Promise<T> {
  try {
    return await work;
  } catch (err) {
    if (err instanceof LeadValidationError) throw new BadRequestError(err.message || fallback);
    throw err;
  }
}

export interface ListLeadsQuery {
  criteria: Omit<LeadSearchCriteria, "agentId">;
  agentId: unknown;
  sort: LeadSort;
  /** undefined = return every match (CRM kanban, post-sync refresh) */
  page?: number;
  limit: number;
}

export interface UpdateLeadInput {
  status?: unknown;
  pipelineStage?: unknown;
  sequenceId?: unknown;
  customFields?: unknown;
  tags?: unknown;
  groupIds?: unknown;
  changeNote?: unknown;
  [field: string]: unknown;
}

export interface BulkUpdateInput {
  agentId: unknown;
  ids: unknown;
  addTags?: unknown;
  removeTags?: unknown;
  addGroupIds?: unknown;
  removeGroupIds?: unknown;
}

export class LeadsService {
  constructor(
    private readonly leads: LeadRepository,
    private readonly attributes: LeadAttributesPort,
    private readonly access: LeadAccessPort,
    private readonly workspace: WorkspacePort,
  ) {}

  // ── Queries ────────────────────────────────────────────────────────────────

  async list(user: SessionUser, q: ListLeadsQuery) {
    const { agentId } = await this.access.workspace(user, q.agentId);
    const criteria: LeadSearchCriteria = { ...q.criteria, agentId };
    const scope = await this.leads.scope(criteria);
    if (!scope) throw new NotFoundError("Group not found in this workspace.");

    if (q.page === undefined) {
      const leads = await this.leads.findAll(scope, q.sort);
      return { leads, total: leads.length, page: 1, limit: leads.length, totalPages: 1 };
    }

    const [{ leads, total }, facets, remainingEligible, jobTitles] = await Promise.all([
      this.leads.findPage(scope, q.sort, q.page, q.limit),
      this.leads.facets(scope),
      // Matches the predicate the outreach run itself uses, so "Run (n left)" is truthful.
      criteria.trashed ? Promise.resolve(0) : this.workspace.countOutreachEligible(agentId, criteria.groupId ?? null),
      this.leads.jobTitles(agentId, criteria.trashed),
    ]);
    return {
      leads,
      total,
      page: q.page,
      limit: q.limit,
      totalPages: Math.max(1, Math.ceil(total / q.limit)),
      ...facets,
      remainingEligible,
      jobTitles,
    };
  }

  async get(user: SessionUser, leadId: string, withGroups: boolean) {
    const { agentId, lead } = await this.access.lead(user, leadId);
    if (!withGroups) return lead;
    // The groups (manual and smart) this lead is in right now.
    return { ...lead, matchedGroups: await this.attributes.groupsForLead(agentId, String(lead._id)) };
  }

  async calls(user: SessionUser, leadId: string) {
    const { agentId, lead } = await this.access.lead(user, leadId);
    return this.workspace.callsForLead(agentId, String(lead._id));
  }

  // ── Create / import ────────────────────────────────────────────────────────

  async createOne(user: SessionUser, body: Record<string, unknown>): Promise<LeadView> {
    const { agentId } = await this.access.workspace(user, body.agentId);
    const defs = await this.attributes.fieldDefs(agentId);
    const input = stripServerManaged(body);
    const attrs = unwrap(await this.attributes.prepareNew(agentId, input, defs));
    const lead = await asBadRequest(this.leads.create({ ...input, ...attrs, agentId }), "Could not create the lead.");
    // Manually added leads don't count against the monthly import quota.
    await this.workspace.adjustLeadCount(agentId, 1);
    return lead;
  }

  async import(user: SessionUser, rows: unknown[]): Promise<LeadView[]> {
    const requestedAgentId = (rows[0] as Record<string, unknown> | undefined)?.agentId;
    const mixed = rows.some((r) => {
      const id = (r as Record<string, unknown> | null)?.agentId;
      return id && String(id) !== String(requestedAgentId);
    });
    if (mixed) throw new BadRequestError("All imported leads must belong to the same workspace.");
    if (rows.length === 0) return [];

    const { agentId } = await this.access.workspace(user, requestedAgentId);
    const defs = await this.attributes.fieldDefs(agentId);
    if (rows.length > MAX_IMPORT_ROWS) throw new BadRequestError("Import at most 5,000 leads at a time.");

    const prepared: Record<string, unknown>[] = [];
    for (let i = 0; i < rows.length; i++) {
      const row = stripServerManaged((rows[i] ?? {}) as Record<string, unknown>);
      const attrs = unwrap(await this.attributes.prepareNew(agentId, row, defs), `Row ${i + 1}: `);
      prepared.push({ ...normalizeImportedLead(row), ...attrs, agentId });
    }

    if (!(await this.workspace.canImportLeads(agentId, rows.length))) {
      throw new ForbiddenError("Plan limit exceeded for scraping/importing leads.");
    }
    const leads = await this.leads.insertMany(prepared);
    await this.workspace.adjustLeadCount(agentId, leads.length);
    await this.workspace.recordLeadsImported(agentId, leads.length);
    return leads;
  }

  // ── Update ─────────────────────────────────────────────────────────────────

  async update(user: SessionUser, leadId: string, body: UpdateLeadInput): Promise<LeadView> {
    const { agentId, lead } = await this.access.lead(user, leadId);
    const by = user.name;
    const note = typeof body.changeNote === "string" && body.changeNote ? body.changeNote.slice(0, 500) : undefined;

    if (body.status !== undefined && !isLeadStatus(body.status)) throw new BadRequestError("Invalid status.");
    if (body.pipelineStage !== undefined && !isPipelineStage(body.pipelineStage)) throw new BadRequestError("Invalid pipeline stage.");
    const { status, pipelineStage } = syncStatusAndStage(
      isLeadStatus(body.status) ? body.status : undefined,
      isPipelineStage(body.pipelineStage) ? body.pipelineStage : undefined,
    );

    const patch: Record<string, unknown> = {};
    for (const key of EDITABLE_FIELDS) if (body[key] !== undefined) patch[key] = body[key];
    if (status !== undefined) patch.status = status;
    if (pipelineStage !== undefined) patch.pipelineStage = pipelineStage;

    const changes: Required<Pick<LeadChanges, "set" | "unset" | "pushHistory">> = { set: { ...patch }, unset: [], pushHistory: [] };

    if (body.sequenceId !== undefined) {
      if (body.sequenceId) {
        if (!(await this.workspace.sequenceExists(agentId, String(body.sequenceId)))) {
          throw new BadRequestError("Sequence not found in this workspace.");
        }
        changes.set.sequenceId = body.sequenceId;
      } else {
        changes.unset.push("sequenceId");
      }
    }

    changes.pushHistory.push(...diffTrackedFields(lead, patch, by, note));

    if (body.customFields !== undefined) {
      const defs = await this.attributes.fieldDefs(agentId);
      const before = lead.customFields ?? {};
      const merged = unwrap(this.attributes.mergeCustomFields(defs, before, body.customFields));
      for (const def of defs) {
        const from = formatFieldValue(def, before[def.key]);
        const to = formatFieldValue(def, merged[def.key]);
        if (from !== to) changes.pushHistory.push(historyEntry(def.label, from || "—", to || "—", by, note));
      }
      changes.set.customFields = merged;
    }
    if (body.tags !== undefined) changes.set.tags = unwrap(this.attributes.cleanTags(body.tags));
    if (body.groupIds !== undefined) changes.set.groupIds = unwrap(await this.attributes.cleanGroupIds(agentId, body.groupIds));

    const saved = await asBadRequest(this.leads.applyChanges(String(lead._id), changes), "Could not save the lead.");

    if (patch.status === "in_outreach") {
      await this.workspace.logActivity({ agentId: lead.agentId, leadId: lead._id, leadName: saved.fullName, channel: "system", event: "Outreach started" });
    }
    return saved;
  }

  async addNote(user: SessionUser, leadId: string, rawText: unknown): Promise<LeadView> {
    if (typeof rawText !== "string" || !rawText.trim()) throw new BadRequestError("Text is required");
    const { lead } = await this.access.lead(user, leadId);
    // The author is whoever is signed in — never a name sent by the browser.
    const author = user.name;
    return this.leads.applyChanges(String(lead._id), {
      pushNote: { text: rawText.trim().slice(0, MAX_NOTE_LENGTH), author, createdAt: new Date() },
      pushHistory: [historyEntry("note", "—", "Added new note/comment", author)],
    });
  }

  async markRecent(user: SessionUser, leadId: string): Promise<LeadView> {
    const { lead } = await this.access.lead(user, leadId);
    const updated = await this.leads.touchRecent(String(lead._id));
    if (!updated) throw new NotFoundError("Not found");
    return updated;
  }

  async bulkUpdate(user: SessionUser, body: BulkUpdateInput) {
    const { agentId } = await this.access.workspace(user, body.agentId);
    const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
    if (ids.length === 0 || ids.length > MAX_BULK_IDS || ids.some((id) => !/^[a-f\d]{24}$/i.test(id))) {
      throw new BadRequestError(`Select between 1 and ${MAX_BULK_IDS} leads.`);
    }

    const change: { addTags?: string[]; removeTags?: string[]; addGroupIds?: GroupRef[]; removeGroupIds?: GroupRef[] } = {};
    for (const key of ["addTags", "removeTags"] as const) {
      if (body[key] !== undefined) change[key] = unwrap(this.attributes.cleanTags(body[key]));
    }
    for (const key of ["addGroupIds", "removeGroupIds"] as const) {
      if (body[key] !== undefined) change[key] = unwrap(await this.attributes.cleanGroupIds(agentId, body[key]));
    }
    if (Object.values(change).every((list) => list.length === 0)) throw new BadRequestError("Nothing to change.");

    return { ok: true, modified: await this.leads.bulkUpdate(agentId, ids, change) };
  }

  // ── Delete / restore ───────────────────────────────────────────────────────

  /** Permanently delete one lead with its conversations and activity. */
  async deleteOne(user: SessionUser, leadId: string) {
    const { agentId, lead } = await this.access.lead(user, leadId);
    await this.leads.purge([String(lead._id)]);
    if (!lead.deletedAt) await this.workspace.adjustLeadCount(agentId, -1);
    return { success: true };
  }

  /**
   * Bulk delete. With ids: those leads; without: every lead with neither email nor phone.
   * Soft (to Trash) unless `permanent`.
   */
  async deleteMany(user: SessionUser, rawAgentId: unknown, ids: string[] | null, permanent: boolean) {
    const { agentId } = await this.access.workspace(user, rawAgentId);
    if (ids && ids.length === 0) return { deleted: 0 };

    const targets = await this.leads.findDeletionTargets(agentId, ids);
    if (targets.length === 0) return { deleted: 0 };
    const active = targets.filter((t) => !t.trashed).map((t) => t.id);

    if (permanent) {
      const deleted = await this.leads.purge(targets.map((t) => t.id));
      // Only leads that were still active (not already trashed) count against leadCount.
      if (active.length) await this.workspace.adjustLeadCount(agentId, -active.length);
      return { deleted, permanent: true };
    }

    if (active.length === 0) return { deleted: 0 };
    await this.leads.moveToTrash(active);
    await this.workspace.adjustLeadCount(agentId, -active.length);
    return { deleted: active.length };
  }

  async restore(user: SessionUser, rawAgentId: unknown, rawIds: unknown) {
    const { agentId } = await this.access.workspace(user, rawAgentId);
    if (!Array.isArray(rawIds) || rawIds.length === 0 || rawIds.some((id) => !/^[a-f\d]{24}$/i.test(String(id)))) {
      throw new BadRequestError("ids[] of valid lead ids are required");
    }
    const restored = await this.leads.restoreFromTrash(agentId, rawIds.map(String));
    if (restored) await this.workspace.adjustLeadCount(agentId, restored);
    return { restored };
  }
}

function historyEntry(field: string, from: string, to: string, by: string, note?: string): HistoryEntry {
  return { field, from, to, by, at: new Date(), note };
}
