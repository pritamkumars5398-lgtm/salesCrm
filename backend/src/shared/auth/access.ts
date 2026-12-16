/**
 * Who may touch what. Same rules as the web app's src/server/auth/access.ts, but
 * framework-free: each check returns the access it proved or throws an AppError.
 *
 * Rules:
 * - a workspace belongs to an organization; members see it if their membership
 *   covers it (admins/owners see all, members only listed workspaces)
 * - superadmins can open anything
 * - "not yours" answers 404, never 403, so other companies' ids don't leak
 */
import { Types } from "mongoose";
import { env } from "@/config/env";
import { User, isAdminRole } from "@/infrastructure/db/models/User";
import { Agent, IAgent } from "@/infrastructure/db/models/Agent";
import { Lead, ILead } from "@/infrastructure/db/models/Lead";
import { Membership, MemberRole } from "@/infrastructure/db/models/Membership";
import { BadRequestError, ForbiddenError, NotFoundError } from "@/shared/errors/app-error";
import { verifySession } from "./session";

export interface SessionUser {
  _id: string;
  name: string;
  email: string;
  isSuperadmin: boolean;
}

export interface WorkspaceAccess {
  user: SessionUser;
  agent: IAgent;
  agentId: string;
  organizationId: string;
  /** null only for superadmins acting on an organization they don't belong to */
  role: MemberRole | null;
  canManage: boolean;
}

export interface AccessOptions {
  /** "admin" for settings, publishing and anything that changes the workspace itself */
  minRole?: MemberRole;
}

const ROLE_RANK: Record<MemberRole, number> = { member: 1, admin: 2, owner: 3 };

export function isSuperadminEmail(email: string): boolean {
  return env.superadminEmails.includes(email.toLowerCase());
}

function assertRole(role: MemberRole, minRole: MemberRole = "member") {
  if (ROLE_RANK[role] < ROLE_RANK[minRole]) {
    throw new ForbiddenError(minRole === "owner" ? "Only the organization owner can do this." : "Only admins can do this.");
  }
}

/** The signed-in user behind a session cookie, or null if it's missing, forged, expired or revoked. */
export async function userFromSessionToken(token: string | undefined): Promise<SessionUser | null> {
  const session = await verifySession(token);
  if (!session || !Types.ObjectId.isValid(session.uid)) return null;
  const user = await User.findById(session.uid).select("name email role sessionVersion").lean();
  if (!user || (user.sessionVersion ?? 0) !== session.sv) return null;
  return { _id: String(user._id), name: user.name, email: user.email, isSuperadmin: isAdminRole(user.role) };
}

export function assertSuperadmin(user: SessionUser): void {
  if (!user.isSuperadmin) throw new ForbiddenError("Superadmin access required.");
}

function membershipCovers(m: { allWorkspaces: boolean; workspaceIds: Types.ObjectId[]; role: MemberRole }, agentId: string) {
  return m.role !== "member" || m.allWorkspaces || m.workspaceIds.some((id) => String(id) === agentId);
}

export async function authorizeWorkspace(
  user: SessionUser,
  agentId: unknown,
  opts: AccessOptions = {},
): Promise<WorkspaceAccess> {
  if (typeof agentId !== "string" || !Types.ObjectId.isValid(agentId)) throw new BadRequestError("A valid agentId is required.");

  const agent = await Agent.findById(agentId);
  if (!agent || agent.deletedAt) throw new NotFoundError("Workspace not found.");

  if (!agent.organizationId) {
    // Pre-organization workspace that hasn't been migrated yet - only its creator may touch it.
    if (user.isSuperadmin || agent.userEmail === user.email) {
      return { user, agent, agentId, organizationId: "", role: "owner", canManage: true };
    }
    throw new NotFoundError("Workspace not found.");
  }

  const organizationId = String(agent.organizationId);
  const membership = await Membership.findOne({ organizationId, userId: user._id }).lean();

  if (!membership || !membershipCovers(membership, agentId)) {
    if (user.isSuperadmin) return { user, agent, agentId, organizationId, role: null, canManage: true };
    throw new NotFoundError("Workspace not found.");
  }

  assertRole(membership.role, opts.minRole);
  return {
    user, agent, agentId, organizationId,
    role: membership.role, canManage: ROLE_RANK[membership.role] >= ROLE_RANK.admin,
  };
}

/** Runs a workspace check but reports "not found" with the caller's own wording. */
async function authorizeWorkspaceAs(user: SessionUser, agentId: string, notFound: string, opts: AccessOptions) {
  try {
    return await authorizeWorkspace(user, agentId, opts);
  } catch (err) {
    if (err instanceof NotFoundError) throw new NotFoundError(notFound);
    throw err;
  }
}

export async function authorizeLead(
  user: SessionUser,
  leadId: unknown,
  opts: AccessOptions = {},
): Promise<WorkspaceAccess & { lead: ILead }> {
  if (typeof leadId !== "string" || !Types.ObjectId.isValid(leadId)) throw new BadRequestError("A valid lead id is required.");
  const lead = await Lead.findById(leadId);
  if (!lead) throw new NotFoundError("Lead not found.");
  const access = await authorizeWorkspaceAs(user, String(lead.agentId), "Lead not found.", opts);
  return { ...access, lead };
}

/** For records that carry an agentId (calls, campaigns, crons, sequences…). */
export async function authorizeRecord<T extends { agentId: unknown }>(
  user: SessionUser,
  record: T | null,
  notFound: string,
  opts: AccessOptions = {},
): Promise<WorkspaceAccess & { record: T }> {
  if (!record) throw new NotFoundError(notFound);
  const access = await authorizeWorkspaceAs(user, String(record.agentId), notFound, opts);
  return { ...access, record };
}

/** The caller's membership in an organization, with a minimum role. */
export async function authorizeOrganization(
  user: SessionUser,
  organizationId: unknown,
  opts: AccessOptions = {},
): Promise<{ user: SessionUser; role: MemberRole | null; organizationId: string }> {
  if (typeof organizationId !== "string" || !Types.ObjectId.isValid(organizationId)) {
    throw new BadRequestError("A valid organizationId is required.");
  }
  const membership = await Membership.findOne({ organizationId, userId: user._id }).lean();
  if (!membership) {
    if (user.isSuperadmin) return { user, role: null, organizationId };
    throw new NotFoundError("Organization not found.");
  }
  assertRole(membership.role, opts.minRole);
  return { user, role: membership.role, organizationId };
}
