/**
 * workspaces feature module.
 *
 * application/ — use cases & domain services for this area
 * http/        — Express/Web handlers (ported App Router routes under here)
 *
 *
 * Application services: team.service, workspace.service
 * HTTP route groups: agents, dashboard, organizations, usage
 */
export const workspacesModule = { name: "workspaces" as const };
