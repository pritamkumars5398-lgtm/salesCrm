import mongoose, { Types, type FilterQuery } from "mongoose";
import { Lead, type ILead } from "@/infrastructure/db/models/Lead";
import { Call } from "@/infrastructure/db/models/Call";
import { Conversation } from "@/infrastructure/db/models/Conversation";
import { Activity } from "@/infrastructure/db/models/Activity";
import { groupFilterById } from "@/modules/leads/application/lead-groups.service";
import { MAX_TAGS_PER_LEAD, normalizeTag } from "@/shared/lib/lead-fields";
import type { LeadView } from "../domain/lead";
import type { LeadFacets, LeadSearchCriteria, LeadSort } from "../domain/lead-search";
import { LeadValidationError, type GroupRef, type LeadChanges, type LeadRepository, type LeadScope } from "../domain/lead.ports";

type Filter = FilterQuery<ILead>;

/**
 * The filter split by axis: the status tabs count across `base + date`, and the
 * sync-date dropdown across `base + status`, so each ignores its own filter.
 */
interface MongoScope extends LeadScope {
  base: Filter;
  status: Filter;
  date: Filter;
  tz: string;
}

const NOT_A_WEBSITE = /facebook\.com|instagram\.com|linkedin\.com|twitter\.com|x\.com|google\.com/i;
const NO_EMAIL = { $or: [{ email: { $in: [null, ""] } }, { email: { $exists: false } }] };
const NO_PHONE = { $or: [{ phone: { $in: [null, ""] } }, { phone: { $exists: false } }] };

const SORTS: Record<LeadSort, Record<string, 1 | -1>> = {
  createdAt: { createdAt: -1, _id: -1 },
  updatedAt: { updatedAt: -1, _id: -1 },
  recentAccessedAt: { recentAccessedAt: -1, _id: -1 },
  deletedAt: { deletedAt: -1, _id: -1 },
};

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * The UTC instants bounding calendar day `YYYY-MM-DD` as it falls in `tz`.
 * Keeps the date filter aligned with the tz-grouped date options, which a
 * server-local `new Date(day)` would not be (servers run in UTC).
 */
function zonedDayRange(day: string, tz: string): { start: Date; end: Date } | null {
  const utcMidnight = new Date(`${day}T00:00:00Z`);
  if (isNaN(utcMidnight.getTime())) return null;
  const shifted = new Date(utcMidnight.toLocaleString("en-US", { timeZone: tz }));
  const offset = shifted.getTime() - utcMidnight.getTime();
  const start = new Date(utcMidnight.getTime() - offset);
  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
}

function rethrowValidation(err: unknown): never {
  if (err instanceof mongoose.Error.ValidationError || err instanceof mongoose.Error.CastError) {
    throw new LeadValidationError(err.message);
  }
  throw err;
}

const asView = (doc: { toJSON(): unknown }) => doc.toJSON() as LeadView;

export class MongoLeadRepository implements LeadRepository {
  async scope(c: LeadSearchCriteria): Promise<LeadScope | null> {
    const base: Filter = { agentId: new Types.ObjectId(c.agentId) };
    // Every condition that needs $or/$and goes here, so filters can't overwrite each other.
    const and: Filter[] = [];

    // Trash shows only soft-deleted leads; every other view hides them.
    base.deletedAt = c.trashed ? { $ne: null } : null;
    if (c.recentOnly) {
      base.deletedAt = null;
      base.recentAccessedAt = { $ne: null };
    }
    if (c.source) base.source = c.source;
    if (c.channel) base.channels = c.channel;
    if (c.location) base.location = c.location;
    if (c.outreachStatus) base.outreachStatus = c.outreachStatus === "none" ? { $in: ["none", null] } : c.outreachStatus;
    if (c.jobTitle) base.jobTitle = { $regex: c.jobTitle, $options: "i" };
    if (c.search) {
      const q = escapeRegex(c.search);
      and.push({ $or: ["fullName", "firstName", "lastName", "company", "email", "phone"].map((f) => ({ [f]: { $regex: q, $options: "i" } })) });
    }
    if (c.missingContact) and.push(NO_EMAIL, NO_PHONE);
    if (c.requireContact) base[c.requireContact] = { $nin: [null, ""] };
    if (c.pipelineStage) base.pipelineStage = c.pipelineStage;
    if (c.website === "yes") base.website = { $nin: [null, ""], $not: NOT_A_WEBSITE };
    if (c.website === "no") and.push({ $or: [{ website: { $in: [null, ""] } }, { website: { $exists: false } }, { website: NOT_A_WEBSITE }] });
    if (c.tag) base.tags = normalizeTag(c.tag);
    if (c.groupId) {
      const group = await groupFilterById(c.agentId, c.groupId);
      if (!group) return null;
      and.push(group as Filter);
    }
    if (c.notCalled) {
      const calledIds = await Call.distinct("leadId", { agentId: c.agentId, isTest: { $ne: true }, leadId: { $type: "objectId" } });
      if (calledIds.length) and.push({ _id: { $nin: calledIds } });
    }
    if (and.length) base.$and = and;

    let date: Filter = {};
    const range = c.addedDate ? zonedDayRange(c.addedDate, c.tz) : null;
    if (range) date = { createdAt: { $gte: range.start, $lt: range.end } };

    const scope: Omit<MongoScope, "__brand"> = { base, status: c.status ? { status: c.status } : {}, date, tz: c.tz };
    return scope as MongoScope;
  }

  private filterOf(scope: LeadScope): Filter {
    const s = scope as MongoScope;
    return { ...s.base, ...s.status, ...s.date };
  }

  async findAll(scope: LeadScope, sort: LeadSort) {
    return (await Lead.find(this.filterOf(scope)).sort(SORTS[sort]).lean()) as LeadView[];
  }

  async findPage(scope: LeadScope, sort: LeadSort, page: number, limit: number) {
    const filter = this.filterOf(scope);
    const [leads, total] = await Promise.all([
      Lead.find(filter).sort(SORTS[sort]).skip((page - 1) * limit).limit(limit).lean(),
      Lead.countDocuments(filter),
    ]);
    return { leads: leads as LeadView[], total };
  }

  async facets(scope: LeadScope): Promise<LeadFacets> {
    const s = scope as MongoScope;
    const [statusGroups, dateGroups] = await Promise.all([
      Lead.aggregate<{ _id: string; count: number }>([
        { $match: { ...s.base, ...s.date } },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]),
      Lead.aggregate<{ _id: string; count: number }>([
        { $match: { ...s.base, ...s.status } },
        { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: s.tz } }, count: { $sum: 1 } } },
        { $sort: { _id: -1 } },
        { $limit: 60 },
      ]),
    ]);

    const statusCounts: Record<string, number> = { all: 0 };
    for (const g of statusGroups) {
      if (!g._id) continue;
      statusCounts[g._id] = g.count;
      statusCounts.all += g.count;
    }
    const dateOptions = dateGroups.filter((g) => g._id).map((g) => ({ value: g._id, count: g.count }));
    return { statusCounts, dateOptions };
  }

  async jobTitles(agentId: string, trashed: boolean) {
    const titles: string[] = await Lead.distinct("jobTitle", { agentId, deletedAt: trashed ? { $ne: null } : null });
    return titles.filter(Boolean).sort((a, b) => a.localeCompare(b));
  }

  async create(input: Record<string, unknown>) {
    try {
      return asView(await Lead.create(input));
    } catch (err) {
      return rethrowValidation(err);
    }
  }

  async insertMany(rows: Record<string, unknown>[]) {
    const docs = await Lead.insertMany(rows);
    return docs.map((d) => asView(d as unknown as { toJSON(): unknown }));
  }

  async applyChanges(leadId: string, changes: LeadChanges) {
    const lead = await Lead.findById(leadId);
    if (!lead) throw new LeadValidationError("Lead not found.");
    if (changes.pushHistory?.length) lead.history.push(...changes.pushHistory);
    if (changes.pushNote) lead.notes.push(changes.pushNote);
    if (changes.set) {
      const { customFields, ...rest } = changes.set;
      lead.set(rest);
      if (customFields !== undefined) {
        lead.customFields = customFields as Record<string, unknown>;
        lead.markModified("customFields"); // Mixed type: Mongoose can't see changes inside it
      }
    }
    for (const path of changes.unset ?? []) lead.set(path, undefined);
    try {
      await lead.save(); // runs the fullName hook and schema validation
    } catch (err) {
      rethrowValidation(err);
    }
    return lead.toObject() as unknown as LeadView;
  }

  async touchRecent(leadId: string) {
    const lead = await Lead.findOneAndUpdate(
      { _id: leadId, deletedAt: null },
      { $set: { recentAccessedAt: new Date() } },
      { new: true, timestamps: false },
    ).lean();
    return lead as LeadView | null;
  }

  async findDeletionTargets(agentId: string, ids: string[] | null) {
    const match: Filter = { agentId };
    if (ids) match._id = { $in: ids };
    else match.$and = [NO_EMAIL, NO_PHONE];
    const targets = await Lead.find(match, "_id deletedAt").lean();
    return targets.map((l) => ({ id: String(l._id), trashed: !!l.deletedAt }));
  }

  async purge(ids: string[]) {
    const leadIds = ids.map((id) => new Types.ObjectId(id));
    const result = await Lead.deleteMany({ _id: { $in: leadIds } });
    await Promise.all([
      Conversation.deleteMany({ leadId: { $in: leadIds } }),
      Activity.deleteMany({ leadId: { $in: leadIds } }),
    ]);
    return result.deletedCount;
  }

  async moveToTrash(ids: string[]) {
    await Lead.updateMany({ _id: { $in: ids } }, { deletedAt: new Date() });
  }

  async restoreFromTrash(agentId: string, ids: string[]) {
    // Only leads currently in Trash, so the leadCount delta stays correct.
    const targets = await Lead.find({ agentId, _id: { $in: ids }, deletedAt: { $ne: null } }, "_id").lean();
    if (targets.length === 0) return 0;
    await Lead.updateMany({ _id: { $in: targets.map((l) => l._id) } }, { deletedAt: null });
    return targets.length;
  }

  async bulkUpdate(agentId: string, ids: string[], change: {
    addTags?: string[]; removeTags?: string[]; addGroupIds?: GroupRef[]; removeGroupIds?: GroupRef[];
  }) {
    // Only this workspace's leads, whatever ids were sent.
    const scope = { _id: { $in: ids.map((id) => new Types.ObjectId(id)) }, agentId: new Types.ObjectId(agentId) };

    const addToSet: Record<string, unknown> = {};
    if (change.addTags?.length) addToSet.tags = { $each: change.addTags };
    if (change.addGroupIds?.length) addToSet.groupIds = { $each: change.addGroupIds };
    // $addToSet and $pull can't touch the same path in one update, so pulls run separately.
    const pull: Record<string, unknown> = {};
    if (change.removeTags?.length) pull.tags = { $in: change.removeTags };
    if (change.removeGroupIds?.length) pull.groupIds = { $in: change.removeGroupIds };

    let modified = 0;
    if (Object.keys(addToSet).length) modified += (await Lead.updateMany(scope, { $addToSet: addToSet })).modifiedCount;
    if (Object.keys(pull).length) modified += (await Lead.updateMany(scope, { $pull: pull })).modifiedCount;

    if (change.addTags?.length) {
      // Trim anything that went over the per-lead cap.
      await Lead.updateMany(
        { ...scope, [`tags.${MAX_TAGS_PER_LEAD}`]: { $exists: true } },
        { $push: { tags: { $each: [], $slice: MAX_TAGS_PER_LEAD } } },
      );
    }
    return modified;
  }
}
