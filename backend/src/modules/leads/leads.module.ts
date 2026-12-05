/** Composition root for the leads module. */
import { LeadsService } from "./application/leads.service";
import { LeadsController } from "./http/leads.controller";
import { leadsRoutes } from "./http/leads.routes";
import { LeadAccessAdapter, LeadAttributesAdapter, MongoWorkspaceAdapter } from "./infrastructure/lead-adapters";
import { MongoLeadRepository } from "./infrastructure/mongo-lead.repository";

export function createLeadsModule() {
  const service = new LeadsService(
    new MongoLeadRepository(),
    new LeadAttributesAdapter(),
    new LeadAccessAdapter(),
    new MongoWorkspaceAdapter(),
  );
  return { service, router: leadsRoutes(new LeadsController(service)) };
}

export const leadsModule = { name: "leads" as const };
