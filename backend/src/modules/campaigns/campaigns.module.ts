/**
 * campaigns feature module.
 *
 * application/ - use cases & domain services for this area
 * http/        - Express/Web handlers (ported App Router routes under here)
 *
 *
 * Application services: campaign.service, outreach.service
 * HTTP route groups: campaigns
 */
export const campaignsModule = { name: "campaigns" as const };
