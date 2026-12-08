/**
 * ai feature module.
 *
 * application/ - use cases & domain services for this area
 * http/        - Express/Web handlers (ported App Router routes under here)
 *
 *
 * Application services: ai.service, assistant-usage.service
 * HTTP route groups: ai, assistant, practice
 */
export const aiModule = { name: "ai" as const };
