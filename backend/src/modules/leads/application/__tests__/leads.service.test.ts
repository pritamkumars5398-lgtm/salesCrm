import { describe, expect, it, beforeEach } from "vitest";
import { LeadsService } from "../leads.service";
import { BadRequestError, ForbiddenError, NotFoundError } from "@/shared/errors/app-error";
import type { SessionUser } from "@/shared/auth/access";
import type { LeadView } from "../../domain/lead";
import type {
  LeadAccessPort, LeadAttributesPort, LeadChanges, LeadRepository, LeadScope, Result, WorkspacePort, GroupRef,
} from "../../domain/lead.ports";
import type { LeadSort } from "../../domain/lead-search";
import { LeadValidationError } from "../../domain/lead.ports";

const user: SessionUser = { _id: "u1", name: "Ada", email: "ada@example.com", isSuperadmin: false };

class FakeLeads implements LeadRepository {
  store = new Map<string, LeadView>();
  seq = 1;
  /** 24-hex ids so restore() validation accepts them */
  nextId() {
    return this.seq.toString(16).padStart(24, "0");
  }
  async scope(): Promise<LeadScope | null> {
    return { __brand: "LeadScope" } as LeadScope;
  }
  async findAll() { return [...this.store.values()]; }
  async findPage(_s: LeadScope, _sort: LeadSort, page: number, limit: number) {
    const leads = [...this.store.values()];
    return { leads: leads.slice((page - 1) * limit, page * limit), total: leads.length };
  }
  async facets() { return { statusCounts: { all: this.store.size, new: this.store.size }, dateOptions: [] }; }
  async jobTitles() { return []; }
  async create(input: Record<string, unknown>) {
    const lead = { _id: this.nextId(), ...input } as LeadView;
    this.seq++;
    this.store.set(String(lead._id), lead);
    return lead;
  }
  async insertMany(rows: Record<string, unknown>[]) {
    return Promise.all(rows.map((r) => this.create(r)));
  }
  async applyChanges(leadId: string, changes: LeadChanges) {
    const lead = this.store.get(leadId);
    if (!lead) throw new LeadValidationError("Lead not found.");
    Object.assign(lead, changes.set ?? {});
    return lead;
  }
  async touchRecent(leadId: string) {
    const lead = this.store.get(leadId);
    if (!lead || lead.deletedAt) return null;
    lead.recentAccessedAt = new Date();
    return lead;
  }
  async findDeletionTargets(agentId: string, ids: string[] | null) {
    return [...this.store.values()]
      .filter((l) => String(l.agentId) === agentId && (!ids || ids.includes(String(l._id))))
      .map((l) => ({ id: String(l._id), trashed: !!l.deletedAt }));
  }
  async purge(ids: string[]) {
    let n = 0;
    for (const id of ids) if (this.store.delete(id)) n++;
    return n;
  }
  async moveToTrash(ids: string[]) {
    for (const id of ids) {
      const l = this.store.get(id);
      if (l) l.deletedAt = new Date();
    }
  }
  async restoreFromTrash(agentId: string, ids: string[]) {
    let n = 0;
    for (const id of ids) {
      const l = this.store.get(id);
      if (l && String(l.agentId) === agentId && l.deletedAt) {
        l.deletedAt = null;
        n++;
      }
    }
    return n;
  }
  async bulkUpdate() { return 0; }
}

class FakeAttrs implements LeadAttributesPort {
  async fieldDefs() { return []; }
  async prepareNew(_a: string, _i: Record<string, unknown>) {
    return { ok: true as const, value: { customFields: {}, tags: [], groupIds: [] } };
  }
  mergeCustomFields(_d: unknown[], current: Record<string, unknown>, patch: unknown): Result<Record<string, unknown>> {
    return { ok: true, value: { ...current, ...(patch as object) } };
  }
  cleanTags(raw: unknown): Result<string[]> {
    if (!Array.isArray(raw)) return { ok: false, error: "tags must be a list." };
    return { ok: true, value: raw.map(String) };
  }
  async cleanGroupIds(): Promise<Result<GroupRef[]>> { return { ok: true, value: [] }; }
  async groupsForLead() { return []; }
}

class FakeAccess implements LeadAccessPort {
  async workspace(_u: SessionUser, agentId: unknown) {
    if (agentId !== "A1") throw new NotFoundError("Workspace not found.");
    return { agentId: "A1" };
  }
  async lead(_u: SessionUser, leadId: unknown) {
    const leads = (globalThis as { __leads?: FakeLeads }).__leads;
    const lead = leads?.store.get(String(leadId));
    if (!lead) throw new NotFoundError("Lead not found.");
    return { agentId: "A1", lead };
  }
}

class FakeWorkspace implements WorkspacePort {
  counts = new Map<string, number>();
  canImport = true;
  async adjustLeadCount(agentId: string, delta: number) {
    this.counts.set(agentId, (this.counts.get(agentId) ?? 0) + delta);
  }
  async canImportLeads() { return this.canImport; }
  async recordLeadsImported() {}
  async countOutreachEligible() { return 0; }
  async sequenceExists() { return false; }
  async logActivity() {}
  async callsForLead() { return []; }
}

describe("LeadsService write paths", () => {
  let leads: FakeLeads;
  let workspace: FakeWorkspace;
  let service: LeadsService;

  beforeEach(() => {
    leads = new FakeLeads();
    workspace = new FakeWorkspace();
    (globalThis as { __leads?: FakeLeads }).__leads = leads;
    service = new LeadsService(leads, new FakeAttrs(), new FakeAccess(), workspace);
  });

  it("creates a lead and bumps leadCount", async () => {
    const lead = await service.createOne(user, { agentId: "A1", firstName: "Bob", lastName: "Builder" });
    expect(String(lead._id)).toMatch(/^[a-f0-9]{24}$/);
    expect(workspace.counts.get("A1")).toBe(1);
  });

  it("imports many leads when under quota", async () => {
    const rows = [
      { agentId: "A1", firstName: "A", lastName: "1" },
      { agentId: "A1", firstName: "B", lastName: "2" },
    ];
    const created = await service.import(user, rows);
    expect(created).toHaveLength(2);
    expect(workspace.counts.get("A1")).toBe(2);
  });

  it("blocks import when plan limit is hit", async () => {
    workspace.canImport = false;
    await expect(service.import(user, [{ agentId: "A1", firstName: "A", lastName: "1" }]))
      .rejects.toBeInstanceOf(ForbiddenError);
  });

  it("soft-deletes then restores", async () => {
    const lead = await service.createOne(user, { agentId: "A1", firstName: "Bob", lastName: "X" });
    const id = String(lead._id);
    await service.deleteMany(user, "A1", [id], false);
    expect(leads.store.get(id)?.deletedAt).toBeTruthy();
    expect(workspace.counts.get("A1")).toBe(0);
    await service.restore(user, "A1", [id]);
    expect(leads.store.get(id)?.deletedAt).toBeNull();
    expect(workspace.counts.get("A1")).toBe(1);
  });

  it("rejects invalid tags on update", async () => {
    const lead = await service.createOne(user, { agentId: "A1", firstName: "Bob", lastName: "X" });
    await expect(service.update(user, String(lead._id), { tags: "nope" as unknown as string[] }))
      .rejects.toBeInstanceOf(BadRequestError);
  });
});
