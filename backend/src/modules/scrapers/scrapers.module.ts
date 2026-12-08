/**
 * scrapers feature module.
 *
 * application/ - use cases & domain services for this area
 * http/        - Express/Web handlers (ported App Router routes under here)
 *
 *
 * Application services: apify.service, sync-preview.service
 * HTTP route groups: apify, llm-scraper
 */
export const scrapersModule = { name: "scrapers" as const };
