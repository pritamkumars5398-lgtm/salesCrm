/**
 * Adapters from the lead ports to code that still lives in the shared services
 * (lead fields/groups, usage, campaigns). When those areas become modules,
 * only these classes change.
 */
import { Types } from "mongoose";
import { Agent } from "@/infrastructure/db/models/Agent";
import { Activity } from "@/infrastructure/db/models/Activity";
import { Call } from "@/infrastructure/db/models/Call";
import { Sequence } from "@/infrastructure/db/models/Sequence";
import { Usage } from "@/infrastructure/db/models/Usage";
import type { MemberRole } from "@/infrastructure/db/models/Membership";
import { authorizeLead, authorizeWorkspace, type SessionUser } from "@/shared/auth/access";
import { checkUsageLimit } from "@/shared/lib/usage-check";
import { currentMonth } from "@/shared/lib/utils/date";
import type { LeadFieldDef } from "@/shared/lib/lead-fields";
import { countEligibleLeads } from "@/modules/campaigns/application/campaign.service";
import { getFieldDefs, groupsForLead } from "@/modules/leads/application/lead-groups.service";
import { cleanGroupIds, cleanTags, mergeCustomFields, prepareNewLeadAttributes } from "@/modules/leads/application/lead-attributes.service";
import type { LeadView } from "../domain/lead";
import type { LeadAccessPort, LeadAttributesPort, WorkspacePort } from "../domain/lead.ports";

export class LeadAccessAdapter implements LeadAccessPort {
  async workspace(user: SessionUser, agentId: unknown, minRole?: MemberRole) {
    const access = await authorizeWorkspace(user, agentId, { minRole });
    return { agentId: access.agentId };
  }

  async lead(user: SessionUser, leadId: unknown, minRole?: MemberRole) {
    const access = await authorizeLead(user, leadId, { minRole });
    return { agentId: access.agentId, lead: access.lead.toObject() as LeadView };
  }
}

export class LeadAttributesAdapter implements LeadAttributesPort {
  fieldDefs(agentId: string) {
    return getFieldDefs(agentId);
  }

  prepareNew(agentId: string, input: Record<string, unknown>, defs: LeadFieldDef[]) {
    return prepareNewLeadAttributes(agentId, input, defs);
  }

  mergeCustomFields(defs: LeadFieldDef[], current: Record<string, unknown>, patch: unknown) {
    return mergeCustomFields(defs, current, patch);
  }

  cleanTags(raw: unknown) {
    return cleanTags(raw);
  }

  cleanGroupIds(agentId: string, raw: unknown) {
    return cleanGroupIds(agentId, raw);
  }

  async groupsForLead(agentId: string, leadId: string) {
    const groups = await groupsForLead(agentId, leadId);
    return groups.map((g) => ({ _id: String(g._id), name: g.name, color: g.color, kind: g.kind }));
  }
}

export class MongoWorkspaceAdapter implements WorkspacePort {
  async adjustLeadCount(agentId: string, delta: number) {
    await Agent.updateOne({ _id: agentId }, { $inc: { leadCount: delta } });
  }

  canImportLeads(agentId: string, count: number) {
    return checkUsageLimit(agentId, "leadsScraped", count);
  }

  async recordLeadsImported(agentId: string, count: number) {
    await Usage.findOneAndUpdate({ agentId, month: currentMonth() }, { $inc: { leadsScraped: count } }, { upsert: true });
  }

  countOutreachEligible(agentId: string, groupId: string | null) {
    return countEligibleLeads(agentId, groupId);
  }

  async sequenceExists(agentId: string, sequenceId: string) {
    if (!Types.ObjectId.isValid(sequenceId)) return false;
    return !!(await Sequence.exists({ _id: sequenceId, agentId }));
  }

  async logActivity(entry: { agentId: unknown; leadId: unknown; leadName?: string; channel: string; event: string }) {
    await Activity.create(entry);
  }

  async callsForLead(agentId: string, leadId: string) {
    // Reclassify AI/bridge failures that were wrongly stored as completed.
    await Call.updateMany(
      {
        leadId,
        agentId,
        status: "completed",
        error: { $regex: /elevenlabs|session failed|gemini|api key|agent.*(unavail|not available)|not available|did not respond|plivo connection error|unable to connect|bridge|override for field/i },
      },
      { $set: { status: "failed" } }
    );
    return Call.find({ leadId, agentId }).sort({ createdAt: -1 }).limit(50).lean();
  }
}
