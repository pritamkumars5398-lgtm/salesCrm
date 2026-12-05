import { beforeAll, afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";
import { startTestMongo, stopTestMongo, clearDatabase } from "../mongo";

let app: Express;

beforeAll(async () => {
  await startTestMongo();
  const { createApp } = await import("@/app");
  app = createApp({ includePorted: false });
}, 60_000);

afterAll(async () => {
  await stopTestMongo();
}, 60_000);

beforeEach(async () => {
  await clearDatabase();
});

function cookie(res: request.Response) {
  const raw = res.headers["set-cookie"];
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  return list.map((c) => String(c).split(";")[0]).join("; ");
}

/** Signup already creates an org; attach one workspace for lead API tests. */
async function seedWorkspaceForEmail(email: string) {
  const { User } = await import("@/infrastructure/db/models/User");
  const { Membership } = await import("@/infrastructure/db/models/Membership");
  const { Agent } = await import("@/infrastructure/db/models/Agent");
  const user = await User.findOne({ email }).lean();
  if (!user) throw new Error("user missing");
  const membership = await Membership.findOne({ userId: user._id, role: "owner" }).lean();
  if (!membership) throw new Error("organization missing after signup");
  const agent = await Agent.create({
    name: "Test Workspace",
    organizationId: membership.organizationId,
    userEmail: email,
    status: "active",
    leadCount: 0,
    businessTemplate: "blank",
  });
  return String(agent._id);
}

describe("auth write paths (http)", () => {
  it("signs up, logs in, rejects bad password", async () => {
    const signup = await request(app)
      .post("/api/auth/signup")
      .send({ name: "Test User", email: "writer@example.com", password: "password1" })
      .expect(201);
    expect(signup.body.email).toBe("writer@example.com");
    const jar = cookie(signup);
    expect(jar).toContain("sa_session=");

    await request(app).get("/api/auth/me").set("Cookie", jar).expect(200);

    await request(app)
      .post("/api/auth/login")
      .send({ email: "writer@example.com", password: "wrong-pass" })
      .expect(401);

    const login = await request(app)
      .post("/api/auth/login")
      .send({ email: "writer@example.com", password: "password1" })
      .expect(200);
    expect(cookie(login)).toContain("sa_session=");
  });
});

describe("leads write paths (http)", () => {
  it("creates, updates, notes, soft-deletes, restores a lead", async () => {
    const signup = await request(app)
      .post("/api/auth/signup")
      .send({ name: "Lead Writer", email: "leads@example.com", password: "password1" })
      .expect(201);
    const jar = cookie(signup);
    const agentId = await seedWorkspaceForEmail("leads@example.com");

    const createdLead = await request(app)
      .post("/api/leads")
      .set("Cookie", jar)
      .send({ agentId, firstName: "Jane", lastName: "Doe", email: "jane@example.com" })
      .expect(201);
    const leadId = createdLead.body._id;
    expect(createdLead.body.firstName).toBe("Jane");

    const updated = await request(app)
      .put(`/api/leads/${leadId}`)
      .set("Cookie", jar)
      .send({ company: "Acme", status: "in_outreach" })
      .expect(200);
    expect(updated.body.company).toBe("Acme");
    expect(updated.body.status).toBe("in_outreach");

    const noted = await request(app)
      .post(`/api/leads/${leadId}/notes`)
      .set("Cookie", jar)
      .send({ text: "Called; interested." })
      .expect(200);
    expect(Array.isArray(noted.body.notes)).toBe(true);
    expect(noted.body.notes.length).toBeGreaterThan(0);

    await request(app)
      .delete(`/api/leads?agentId=${agentId}&ids=${leadId}`)
      .set("Cookie", jar)
      .expect(200);

    const trashed = await request(app)
      .get(`/api/leads?agentId=${agentId}&trashed=1&page=1`)
      .set("Cookie", jar)
      .expect(200);
    expect(trashed.body.leads.some((l: { _id: string }) => l._id === leadId)).toBe(true);

    await request(app)
      .patch("/api/leads")
      .set("Cookie", jar)
      .send({ agentId, ids: [leadId] })
      .expect(200);

    const active = await request(app)
      .get(`/api/leads?agentId=${agentId}&page=1`)
      .set("Cookie", jar)
      .expect(200);
    expect(active.body.leads.some((l: { _id: string }) => l._id === leadId)).toBe(true);
  });

  it("imports a small batch of leads", async () => {
    const signup = await request(app)
      .post("/api/auth/signup")
      .send({ name: "Imp", email: "imp@example.com", password: "password1" })
      .expect(201);
    const jar = cookie(signup);
    const agentId = await seedWorkspaceForEmail("imp@example.com");

    const res = await request(app)
      .post("/api/leads")
      .set("Cookie", jar)
      .send([
        { agentId, firstName: "A", lastName: "One", email: "a1@example.com" },
        { agentId, firstName: "B", lastName: "Two", email: "a2@example.com" },
      ])
      .expect(201);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBe(2);
  });
});
