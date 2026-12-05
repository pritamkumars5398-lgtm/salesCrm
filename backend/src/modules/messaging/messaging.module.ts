/**
 * messaging feature module.
 *
 * application/ — use cases & domain services for this area
 * http/        — Express/Web handlers (ported App Router routes under here)
 *
 *
 * Application services: email-sync.service, inbound-routing.service, owner-alert.service, sms.service, whatsapp.service
 * HTTP route groups: conversations, email, sms, webhooks, whatsapp
 */
export const messagingModule = { name: "messaging" as const };
