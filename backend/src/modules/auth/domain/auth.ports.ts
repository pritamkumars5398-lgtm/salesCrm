/**
 * What the auth use cases need from the outside world. The application layer
 * depends only on these interfaces; infrastructure/ provides the Mongo versions.
 */
import type { MemberRole } from "@/infrastructure/db/models/Membership";

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  sessionVersion: number;
}

export interface UserRepository {
  findByEmail(email: string): Promise<UserRecord | null>;
  findById(id: string): Promise<UserRecord | null>;
  /** Throws DuplicateEmailError if the email is taken. */
  create(input: { name: string; email: string; passwordHash: string }): Promise<UserRecord>;
  updatePasswordHash(id: string, passwordHash: string): Promise<void>;
  /** Sets a new hash and bumps sessionVersion; returns the new version. */
  changePassword(id: string, passwordHash: string): Promise<number>;
  updateName(id: string, name: string): Promise<void>;
}

export interface SetupRequestInput {
  name: string;
  email: string;
  phone: string;
  businessName: string;
  businessWebsite: string;
  businessServices: string;
  docLink: string;
  customPrompt: string;
}

export interface SetupRequestRepository {
  create(input: SetupRequestInput): Promise<{ id: string }>;
}

export interface MembershipSummary {
  organizations: { _id: string; name: string; role: MemberRole; plan: string }[];
  workspaces: unknown[];
}

/** Organization side effects of signing in (lives in the workspaces area). */
export interface OrganizationGateway {
  /** Joins pending invites, or creates the user's own organization on first sign-in. */
  ensureForUser(user: { id: string; name: string; email: string }): Promise<void>;
  listForUser(userId: string): Promise<MembershipSummary>;
}

export class DuplicateEmailError extends Error {}
