/** Composition root for the auth module: builds the object graph once. */
import { AuthService } from "./application/auth.service";
import { AuthController } from "./http/auth.controller";
import { authRoutes } from "./http/auth.routes";
import { MongoSetupRequestRepository } from "./infrastructure/mongo-setup-request.repository";
import { MongoUserRepository } from "./infrastructure/mongo-user.repository";
import { WorkspaceServiceOrganizationGateway } from "./infrastructure/organization.gateway";

export function createAuthModule() {
  const service = new AuthService(
    new MongoUserRepository(),
    new MongoSetupRequestRepository(),
    new WorkspaceServiceOrganizationGateway(),
  );
  return { service, router: authRoutes(new AuthController(service)) };
}

export const authModule = { name: "auth" as const };
