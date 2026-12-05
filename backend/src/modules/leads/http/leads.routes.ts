import { Router } from "express";
import { requireAuth } from "@/shared/auth/auth.middleware";
import type { LeadsController } from "./leads.controller";

/**
 * Mounted at /api/leads. Every route needs a session; the workspace/lead access
 * check happens in the use case.
 *
 * Still served by the web app (they depend on calls/outreach and live events):
 * POST /:id/call, POST /:id/outreach, POST /:id/mark-booked, GET|POST /:id/response
 */
export function leadsRoutes(c: LeadsController): Router {
  const r = Router();
  r.use(requireAuth);

  r.get("/", c.list);
  r.post("/", c.create);
  r.delete("/", c.deleteMany);
  r.patch("/", c.restore);
  r.post("/bulk", c.bulkUpdate);

  r.get("/:id", c.get);
  r.put("/:id", c.update);
  r.delete("/:id", c.remove);
  r.post("/:id/notes", c.addNote);
  r.post("/:id/recent", c.markRecent);
  r.get("/:id/calls", c.calls);
  return r;
}
