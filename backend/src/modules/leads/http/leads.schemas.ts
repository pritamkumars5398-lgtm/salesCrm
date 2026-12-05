import { z } from "zod";
import type { LeadSort } from "../domain/lead-search";

const MAX_PAGE_SIZE = 200;
const DEFAULT_PAGE_SIZE = 25;
const MAX_RECENT = 40;

/** ?a=1&a=2 arrives as an array; like URLSearchParams.get, use the first. */
const first = (v: unknown) => (Array.isArray(v) ? v[0] : v);

/** Optional filter: "" and "all" mean "don't filter". */
const filter = () => z.preprocess((v) => {
  const s = first(v);
  return typeof s === "string" && s !== "" && s !== "all" ? s : undefined;
}, z.string().optional());

const flag = (on: string) => z.preprocess((v) => first(v) === on, z.boolean());

function validTimezone(tz: unknown): string {
  if (typeof tz !== "string" || !tz) return "UTC";
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return tz;
  } catch {
    return "UTC"; // a bad IANA name would make Mongo throw
  }
}

const SORTS: LeadSort[] = ["updatedAt", "recentAccessedAt", "deletedAt"];

/** GET /api/leads query string. */
export const listLeadsQuerySchema = z
  .object({
    agentId: z.preprocess(first, z.unknown()),
    status: filter(),
    q: z.preprocess((v) => String(first(v) ?? "").trim() || undefined, z.string().optional()),
    source: filter(),
    channel: filter(),
    location: filter(),
    outreachStatus: filter(),
    jobTitle: filter(),
    pipelineStage: filter(),
    website: filter(),
    groupId: filter(),
    tag: filter(),
    addedDate: filter(),
    requireContact: z.preprocess(first, z.unknown()),
    missingContact: flag("true"),
    notCalled: flag("1"),
    trashed: flag("1"),
    recent: flag("1"),
    tz: z.preprocess((v) => validTimezone(first(v)), z.string()),
    sort: z.preprocess(first, z.unknown()),
    page: z.preprocess(first, z.unknown()),
    limit: z.preprocess(first, z.unknown()),
  })
  .transform((p) => {
    const requestedLimit = Math.min(MAX_PAGE_SIZE, Math.max(1, Number(p.limit) || DEFAULT_PAGE_SIZE));
    return {
      agentId: p.agentId,
      // Sorting is opt-in so the Leads table keeps newest-created order; the CRM pipeline asks explicitly.
      sort: (SORTS as unknown[]).includes(p.sort) ? (p.sort as LeadSort) : ("createdAt" as const),
      // Without ?page every match is returned (CRM kanban, post-sync refresh).
      page: p.page === undefined ? undefined : Math.max(1, Number(p.page) || 1),
      limit: p.recent ? Math.min(MAX_RECENT, requestedLimit) : requestedLimit,
      criteria: {
        status: p.status,
        search: p.q,
        source: p.source,
        channel: p.channel,
        location: p.location,
        outreachStatus: p.outreachStatus,
        jobTitle: p.jobTitle,
        pipelineStage: p.pipelineStage,
        tag: p.tag,
        groupId: p.groupId,
        addedDate: p.addedDate,
        missingContact: p.missingContact,
        requireContact: p.requireContact === "email" || p.requireContact === "phone" ? (p.requireContact as "email" | "phone") : undefined,
        website: p.website === "yes" || p.website === "no" ? (p.website as "yes" | "no") : undefined,
        notCalled: p.notCalled,
        trashed: p.trashed,
        recentOnly: p.recent,
        tz: p.tz,
      },
    };
  });

/** DELETE /api/leads query string. */
export const deleteLeadsQuerySchema = z
  .object({
    agentId: z.preprocess(first, z.unknown()),
    ids: z.preprocess(first, z.unknown()),
    permanent: flag("1"),
  })
  .transform((p) => ({
    agentId: p.agentId,
    permanent: p.permanent,
    // ids given → only valid ones (maybe none); no ids → every lead without email and phone
    ids: typeof p.ids === "string" && p.ids
      ? p.ids.split(",").map((s) => s.trim()).filter((s) => /^[a-f\d]{24}$/i.test(s))
      : null,
  }));
