import type { Request, Response } from "express";
import { currentUser } from "@/shared/auth/auth.middleware";
import { BadRequestError } from "@/shared/errors/app-error";
import { parseInput } from "@/shared/http/validate";
import type { LeadsService } from "../application/leads.service";
import { deleteLeadsQuerySchema, listLeadsQuerySchema } from "./leads.schemas";

type IdParams = { id: string };

/** Express 5 leaves req.body undefined when there is no body. */
const bodyOf = (req: Request): Record<string, unknown> => (req.body && typeof req.body === "object" ? req.body : {});

export class LeadsController {
  constructor(private readonly leads: LeadsService) {}

  list = async (req: Request, res: Response) => {
    const query = parseInput(listLeadsQuerySchema, req.query);
    res.json(await this.leads.list(currentUser(req), query));
  };

  /** One lead (object body) or an import (array body). */
  create = async (req: Request, res: Response) => {
    const body: unknown = req.body;
    if (!body || typeof body !== "object") throw new BadRequestError("Invalid body.");
    const user = currentUser(req);
    const result = Array.isArray(body)
      ? await this.leads.import(user, body)
      : await this.leads.createOne(user, body as Record<string, unknown>);
    res.status(201).json(result);
  };

  deleteMany = async (req: Request, res: Response) => {
    const { agentId, ids, permanent } = parseInput(deleteLeadsQuerySchema, req.query);
    res.json(await this.leads.deleteMany(currentUser(req), agentId, ids, permanent));
  };

  /** Restore soft-deleted leads from Trash. Body: { agentId, ids } */
  restore = async (req: Request, res: Response) => {
    const { agentId, ids } = bodyOf(req);
    res.json(await this.leads.restore(currentUser(req), agentId, ids));
  };

  /** Tag / group many leads at once. */
  bulkUpdate = async (req: Request, res: Response) => {
    const body = bodyOf(req);
    res.json(await this.leads.bulkUpdate(currentUser(req), { ...body, agentId: body.agentId, ids: body.ids }));
  };

  get = async (req: Request<IdParams>, res: Response) => {
    res.json(await this.leads.get(currentUser(req), req.params.id, req.query.groups === "1"));
  };

  update = async (req: Request<IdParams>, res: Response) => {
    res.json(await this.leads.update(currentUser(req), req.params.id, bodyOf(req)));
  };

  remove = async (req: Request<IdParams>, res: Response) => {
    res.json(await this.leads.deleteOne(currentUser(req), req.params.id));
  };

  addNote = async (req: Request<IdParams>, res: Response) => {
    res.json(await this.leads.addNote(currentUser(req), req.params.id, bodyOf(req).text));
  };

  markRecent = async (req: Request<IdParams>, res: Response) => {
    res.json(await this.leads.markRecent(currentUser(req), req.params.id));
  };

  calls = async (req: Request<IdParams>, res: Response) => {
    res.json(await this.leads.calls(currentUser(req), req.params.id));
  };
}
