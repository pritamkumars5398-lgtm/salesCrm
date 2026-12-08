/**
 * admin feature module.
 *
 * application/ - use cases & domain services for this area
 * http/        - Express/Web handlers (ported App Router routes under here)
 *
 *
 * Application services: admin.service
 * HTTP route groups: admin, superadmin
 */
export const adminModule = { name: "admin" as const };
