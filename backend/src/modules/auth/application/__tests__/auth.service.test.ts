import { describe, expect, it, beforeEach } from "vitest";
import { AuthService } from "../auth.service";
import { hashPassword } from "@/shared/auth/password";
import { BadRequestError, UnauthorizedError } from "@/shared/errors/app-error";
import type {
  OrganizationGateway,
  SetupRequestRepository,
  UserRecord,
  UserRepository,
} from "../../domain/auth.ports";
import { DuplicateEmailError } from "../../domain/auth.ports";

class FakeUsers implements UserRepository {
  private byEmail = new Map<string, UserRecord>();
  private byId = new Map<string, UserRecord>();
  private seq = 1;

  async findByEmail(email: string) {
    return this.byEmail.get(email) ?? null;
  }
  async findById(id: string) {
    return this.byId.get(id) ?? null;
  }
  async create(input: { name: string; email: string; passwordHash: string }) {
    if (this.byEmail.has(input.email)) throw new DuplicateEmailError(input.email);
    const user: UserRecord = { id: `u${this.seq++}`, sessionVersion: 0, ...input };
    this.byEmail.set(user.email, user);
    this.byId.set(user.id, user);
    return user;
  }
  async updatePasswordHash(id: string, passwordHash: string) {
    const u = this.byId.get(id)!;
    u.passwordHash = passwordHash;
  }
  async changePassword(id: string, passwordHash: string) {
    const u = this.byId.get(id)!;
    u.passwordHash = passwordHash;
    u.sessionVersion += 1;
    return u.sessionVersion;
  }
  async updateName(id: string, name: string) {
    this.byId.get(id)!.name = name;
  }
}

class FakeSetup implements SetupRequestRepository {
  created: unknown[] = [];
  async create(input: Parameters<SetupRequestRepository["create"]>[0]) {
    this.created.push(input);
    return { id: "req1" };
  }
}

class FakeOrgs implements OrganizationGateway {
  ensured: string[] = [];
  async ensureForUser(user: { id: string }) {
    this.ensured.push(user.id);
  }
  async listForUser() {
    return { organizations: [], workspaces: [] };
  }
}

describe("AuthService", () => {
  let users: FakeUsers;
  let orgs: FakeOrgs;
  let auth: AuthService;

  beforeEach(() => {
    users = new FakeUsers();
    orgs = new FakeOrgs();
    auth = new AuthService(users, new FakeSetup(), orgs);
  });

  it("signs up and returns a session token", async () => {
    const result = await auth.signup({ name: "Ada", email: "ada@example.com", password: "password1" });
    expect(result.user.email).toBe("ada@example.com");
    expect(result.token.split(".")).toHaveLength(2);
    expect(orgs.ensured).toEqual(["u1"]);
  });

  it("rejects duplicate signup", async () => {
    await auth.signup({ name: "Ada", email: "ada@example.com", password: "password1" });
    await expect(auth.signup({ name: "Ada", email: "ada@example.com", password: "password1" }))
      .rejects.toBeInstanceOf(BadRequestError);
  });

  it("logs in with the right password", async () => {
    await auth.signup({ name: "Ada", email: "ada@example.com", password: "password1" });
    const result = await auth.login("ada@example.com", "password1");
    expect(result.user.name).toBe("Ada");
  });

  it("rejects a bad password", async () => {
    await users.create({ name: "Ada", email: "ada@example.com", passwordHash: hashPassword("password1") });
    await expect(auth.login("ada@example.com", "nope")).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("changes password and bumps session version", async () => {
    const { token: _t } = await auth.signup({ name: "Ada", email: "ada@example.com", password: "password1" });
    const user = await users.findByEmail("ada@example.com");
    const token = await auth.changePassword(user!.id, "password1", "password2");
    expect(token.split(".")).toHaveLength(2);
    expect((await users.findById(user!.id))!.sessionVersion).toBe(1);
    await expect(auth.login("ada@example.com", "password1")).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(auth.login("ada@example.com", "password2")).resolves.toMatchObject({ user: { email: "ada@example.com" } });
  });
});
