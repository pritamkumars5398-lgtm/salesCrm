/**
 * settings feature module.
 *
 * application/ - use cases & domain services for this area
 * http/        - Express/Web handlers (ported App Router routes under here)
 *
 *
 * Application services: channel-status.service, integration-status.service, platform-credentials, playbook.service, settings.service, voice-options.service
 * HTTP route groups: channels, integrations, settings
 */
export const settingsModule = { name: "settings" as const };
