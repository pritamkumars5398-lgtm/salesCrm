/** Everything the lead list can be filtered and sorted by. `undefined` means "don't filter". */
export interface LeadSearchCriteria {
  agentId: string;
  status?: string;
  search?: string;
  source?: string;
  channel?: string;
  location?: string;
  /** "none" also matches leads with no outreach status at all */
  outreachStatus?: string;
  jobTitle?: string;
  pipelineStage?: string;
  tag?: string;
  groupId?: string;
  /** leads with neither email nor phone */
  missingContact: boolean;
  requireContact?: "email" | "phone";
  /** yes = has a real website (not a social profile), no = doesn't */
  website?: "yes" | "no";
  /** only leads that never had a real (non-test) call */
  notCalled: boolean;
  /** calendar day YYYY-MM-DD in `tz` (sync batch day) */
  addedDate?: string;
  trashed: boolean;
  recentOnly: boolean;
  /** IANA timezone, already validated */
  tz: string;
}

export type LeadSort = "createdAt" | "updatedAt" | "recentAccessedAt" | "deletedAt";

export interface LeadFacets {
  /** counts per status, ignoring the status filter so tabs don't zero each other */
  statusCounts: Record<string, number>;
  /** sync-batch days, ignoring the date filter */
  dateOptions: { value: string; count: number }[];
}
