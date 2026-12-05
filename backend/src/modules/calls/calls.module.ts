/**
 * calls feature module.
 *
 * application/ — use cases & domain services for this area
 * http/        — Express/Web handlers (ported App Router routes under here)
 *
 *
 * Application services: call-prompt, call.service, elevenlabs.service, gemini-voice.service, saved-calls.service
 * HTTP route groups: calls, voice
 */
export const callsModule = { name: "calls" as const };
