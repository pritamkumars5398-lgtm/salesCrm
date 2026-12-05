/**
 * Sync preview payload shape returned by GET/POST /api/... sync endpoints.
 * Kept on the client so SyncPreviewModal does not import server services.
 */
export type ScraperType = "google-maps" | "linkedin" | "justdial" | "custom";

export interface SyncPreviewScraper {
  scraperType: ScraperType;
  search: string;
  actorId: string;
  /** results asked from Apify; null when the actor input doesn't say */
  maxResults: number | null;
}

export interface SyncPreviewLlm {
  type: "openai" | "anthropic" | "gemini";
  label: string;
  model: string;
  ready: boolean;
  problem?: string;
}

export interface SyncPreview {
  apify: {
    enabled: boolean;
    tokenSet: boolean;
    scrapers: SyncPreviewScraper[];
    /** scrapers that are switched off or not set up, with why */
    skipped: { scraperType: ScraperType; reason: string }[];
  };
  llms: SyncPreviewLlm[];
  quota: { limit: number; used: number; remaining: number | null };
  existingLeads: number;
  /** the most new leads this sync can add before dedup and the plan cap */
  maxNewLeads: number;
  filterSummary?: string;
  /** the workspace's usual search, to prefill the Sync window */
  defaults: { keyword: string; locations: string[] };
  /** a sync can't usefully start while any of these is true */
  blockers: string[];
  warnings: string[];
}
