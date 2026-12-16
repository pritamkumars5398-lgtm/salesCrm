/**
 * Next.js-shaped access helpers for mechanically ported App Router handlers.
 * Same return shape as the web app's src/server/auth/access.ts (`{ ok, response }`),
 * but uses our NextResponse shim instead of next/server.
 *
 * New modules should use shared/auth/access.ts (throws AppError) instead.
 */
import { Types } from "mongoose";
import { connectDB } from "@/infrastructure/db/connection";
import { User, isAdminRole } from "@/infrastructure/db/models/User";
import { Agent, IAgent } from "@/infrastructure/db/models/Agent";
import { Lead, ILead } from "@/infrastructure/db/models/Lead";
import { Membership, MemberRole } from "@/infrastructure/db/models/Membership";
import { NextResponse } from "@/shared/http/next-response";
import { SESSION_COOKIE, readCookie, verifySession } from "@/shared/auth/session";
import { SESSION_EXPIRED_ERROR } from "@/shared/auth/session-messages";
import { env } from "@/config/env";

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
  role: MemberRole | null;
  canManage: boolean;
}

type Denied = { ok: false; response: NextResponse };

const ROLE_RANK: Record<MemberRole, number> = { member: 1, admin: 2, owner: 3 };

export function isSuperadminEmail(email: string): boolean {
  return env.superadminEmails.includes(email.toLowerCase());
}

export function deny(status: 400 | 401 | 403 | 404, error: string): Denied {
  return { ok: false, response: NextResponse.json({ error }, { status }) };
}

export async function getSessionUser(req: Request): Promise<SessionUser | null> {
  const session = await verifySession(readCookie(req.headers.get("cookie"), SESSION_COOKIE));
  if (!session || !Types.ObjectId.isValid(session.uid)) return null;
  await connectDB();
  const user = await User.findById(session.uid).select("name email role sessionVersion").lean();
  if (!user || (user.sessionVersion ?? 0) !== session.sv) return null;
  return { _id: String(user._id), name: user.name, email: user.email, isSuperadmin: isAdminRole(user.role) };
}

export async function authorizeUser(req: Request): Promise<{ ok: true; user: SessionUser } | Denied> {
  const user = await getSessionUser(req);
  if (!user) return deny(401, SESSION_EXPIRED_ERROR);
  return { ok: true, user };
}

export async function authorizeSuperadmin(req: Request): Promise<{ ok: true; user: SessionUser } | Denied> {
  const auth = await authorizeUser(req);
  if (!auth.ok) return auth;
  if (!auth.user.isSuperadmin) return deny(403, "Superadmin access required.");
  return auth;
}

function membershipCovers(m: { allWorkspaces: boolean; workspaceIds: Types.ObjectId[]; role: MemberRole }, agentId: string) {
  return m.role !== "member" || m.allWorkspaces || m.workspaceIds.some((id) => String(id) === agentId);
}

export async function authorizeWorkspace(
  req: Request,
  agentId: string | null | undefined,
  opts: { minRole?: MemberRole } = {},
): Promise<({ ok: true } & WorkspaceAccess) | Denied> {
  if (!agentId || !Types.ObjectId.isValid(agentId)) return deny(400, "A valid agentId is required.");
  const auth = await authorizeUser(req);
  if (!auth.ok) return auth;

  const agent = await Agent.findById(agentId);
  if (!agent || agent.deletedAt) return deny(404, "Workspace not found.");
  if (!agent.organizationId) {
    if (auth.user.isSuperadmin || agent.userEmail === auth.user.email) {
      return { ok: true, user: auth.user, agent, agentId, organizationId: "", role: "owner", canManage: true };
    }
    return deny(404, "Workspace not found.");
  }

  const organizationId = String(agent.organizationId);
  const membership = await Membership.findOne({ organizationId, userId: auth.user._id }).lean();

  if (!membership || !membershipCovers(membership, agentId)) {
    if (auth.user.isSuperadmin) {
      return { ok: true, user: auth.user, agent, agentId, organizationId, role: null, canManage: true };
    }
    return deny(404, "Workspace not found.");
  }

  const minRole = opts.minRole ?? "member";
  if (ROLE_RANK[membership.role] < ROLE_RANK[minRole]) {
    return deny(403, minRole === "owner" ? "Only the organization owner can do this." : "Only admins can do this.");
  }
  return {
    ok: true, user: auth.user, agent, agentId, organizationId,
    role: membership.role, canManage: ROLE_RANK[membership.role] >= ROLE_RANK.admin,
  };
}

export async function authorizeLead(
  req: Request,
  leadId: string | null | undefined,
  opts: { minRole?: MemberRole } = {},
): Promise<({ ok: true; lead: ILead } & WorkspaceAccess) | Denied> {
  if (!leadId || !Types.ObjectId.isValid(leadId)) return deny(400, "A valid lead id is required.");
  await connectDB();
  const lead = await Lead.findById(leadId);
  if (!lead) return deny(404, "Lead not found.");
  const access = await authorizeWorkspace(req, String(lead.agentId), opts);
  if (!access.ok) return access.response.status === 404 ? deny(404, "Lead not found.") : access;
  return { ...access, lead };
}

export async function authorizeRecord<T extends { agentId: unknown }>(
  req: Request,
  record: T | null,
  notFound: string,
  opts: { minRole?: MemberRole } = {},
): Promise<({ ok: true; record: T } & WorkspaceAccess) | Denied> {
  if (!record) return deny(404, notFound);
  const access = await authorizeWorkspace(req, String(record.agentId), opts);
  if (!access.ok) return access.response.status === 404 ? deny(404, notFound) : access;
  return { ...access, record };
}

export async function authorizeOrganization(
  req: Request,
  organizationId: string | null | undefined,
  opts: { minRole?: MemberRole } = {},
): Promise<({ ok: true; user: SessionUser; role: MemberRole | null; organizationId: string }) | Denied> {
  if (!organizationId || !Types.ObjectId.isValid(organizationId)) return deny(400, "A valid organizationId is required.");
  const auth = await authorizeUser(req);
  if (!auth.ok) return auth;
  const membership = await Membership.findOne({ organizationId, userId: auth.user._id }).lean();
  if (!membership) {
    if (auth.user.isSuperadmin) return { ok: true, user: auth.user, role: null, organizationId };
    return deny(404, "Organization not found.");
  }
  const minRole = opts.minRole ?? "member";
  if (ROLE_RANK[membership.role] < ROLE_RANK[minRole]) {
    return deny(403, minRole === "owner" ? "Only the organization owner can do this." : "Only admins can do this.");
  }
  return { ok: true, user: auth.user, role: membership.role, organizationId };
}
