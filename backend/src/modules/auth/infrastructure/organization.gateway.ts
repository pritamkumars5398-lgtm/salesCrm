import { ensureOrganizationForUser, listWorkspacesForUser } from "@/modules/workspaces/application/workspace.service";
import type { OrganizationGateway } from "../domain/auth.ports";

/** Adapter over the workspace service until it becomes its own module. */
export class WorkspaceServiceOrganizationGateway implements OrganizationGateway {
  ensureForUser(user: { id: string; name: string; email: string }) {
    return ensureOrganizationForUser({ _id: user.id, name: user.name, email: user.email });
  }

  listForUser(userId: string) {
    return listWorkspacesForUser(userId);
  }
}
