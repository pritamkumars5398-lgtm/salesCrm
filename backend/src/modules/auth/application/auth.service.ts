/**
 * Auth use cases. No Express, no Mongoose: everything outside comes in through
 * the ports, so this file can be unit-tested with in-memory fakes.
 */
import { hashPassword, verifyPassword } from "@/shared/auth/password";
import { signSession } from "@/shared/auth/session";
import { BadRequestError, UnauthorizedError } from "@/shared/errors/app-error";
import type { SessionUser } from "@/shared/auth/access";
import {
  DuplicateEmailError,
  type OrganizationGateway,
  type SetupRequestInput,
  type SetupRequestRepository,
  type UserRecord,
  type UserRepository,
} from "../domain/auth.ports";

export interface SignedIn {
  user: { name: string; email: string };
  /** session cookie value */
  token: string;
}

export const SETUP_REQUEST_RECEIVED =
  "Your setup request has been received. Our team will contact you shortly to review your requirements, configure your dedicated AI voice & outreach engines, and set up your account.";

export class AuthService {
  constructor(
    private readonly users: UserRepository,
    private readonly setupRequests: SetupRequestRepository,
    private readonly organizations: OrganizationGateway,
  ) {}

  async login(email: string, password: string): Promise<SignedIn> {
    const user = await this.users.findByEmail(email);
    const check = user ? verifyPassword(password, user.passwordHash) : { ok: false, needsRehash: false };
    if (!user || !check.ok) throw new UnauthorizedError("Invalid email or password.");

    // Accounts from before salted hashing get upgraded on their next login.
    if (check.needsRehash) await this.users.updatePasswordHash(user.id, hashPassword(password));
    return this.startSession(user);
  }

  async signup(input: { name: string; email: string; password: string }): Promise<SignedIn> {
    let user: UserRecord;
    try {
      user = await this.users.create({ name: input.name.slice(0, 80), email: input.email, passwordHash: hashPassword(input.password) });
    } catch (err) {
      if (err instanceof DuplicateEmailError) throw new BadRequestError("An account with this email already exists.");
      throw err;
    }
    return this.startSession(user);
  }

  /** Signs out every other session (sessionVersion bump) and returns a fresh token for this one. */
  async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<string> {
    const user = await this.users.findById(userId);
    if (!user || !verifyPassword(currentPassword, user.passwordHash).ok) {
      throw new BadRequestError("Your current password is wrong.");
    }
    const sv = await this.users.changePassword(user.id, hashPassword(newPassword));
    return signSession({ uid: user.id, email: user.email, sv });
  }

  async me(user: SessionUser) {
    // Cheap when nothing is pending; picks up invites sent while the user was signed in.
    await this.organizations.ensureForUser({ id: user._id, name: user.name, email: user.email });
    const { organizations, workspaces } = await this.organizations.listForUser(user._id);
    return {
      user: { name: user.name, email: user.email, isSuperadmin: user.isSuperadmin },
      organizations,
      workspaces,
    };
  }

  async rename(userId: string, rawName: string): Promise<string> {
    const name = rawName.replace(/\s+/g, " ").trim().slice(0, 80);
    if (!name) throw new BadRequestError("Enter your name.");
    await this.users.updateName(userId, name);
    return name;
  }

  async requestAccess(input: SetupRequestInput) {
    const { id } = await this.setupRequests.create({
      name: input.name.slice(0, 80),
      email: input.email,
      phone: input.phone.slice(0, 30),
      businessName: input.businessName.slice(0, 120),
      businessWebsite: input.businessWebsite.slice(0, 200),
      businessServices: input.businessServices.slice(0, 1000),
      docLink: input.docLink.slice(0, 500),
      customPrompt: input.customPrompt.slice(0, 2000),
    });
    return { success: true, message: SETUP_REQUEST_RECEIVED, requestId: id };
  }

  private async startSession(user: UserRecord): Promise<SignedIn> {
    // Joins any organization that invited this email; otherwise creates the user's own.
    await this.organizations.ensureForUser({ id: user.id, name: user.name, email: user.email });
    const token = await signSession({ uid: user.id, email: user.email, sv: user.sessionVersion });
    return { user: { name: user.name, email: user.email }, token };
  }
}
