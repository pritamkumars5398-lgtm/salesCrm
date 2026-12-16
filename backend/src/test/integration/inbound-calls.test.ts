import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { startTestMongo, stopTestMongo, clearDatabase } from "../mongo";

const realFetch = globalThis.fetch;

beforeAll(async () => { await startTestMongo(); }, 60_000);
afterAll(async () => { globalThis.fetch = realFetch; await stopTestMongo(); }, 60_000);
beforeEach(async () => {
  await clearDatabase();
  process.env.TELEPHONY_BRIDGE_ACTIVE = "1";
  process.env.PUBLIC_APP_URL = "https://calls.example.test";
  // No network in these tests: anything that tries gets an error (and must cope).
  globalThis.fetch = vi.fn(async () => { throw new Error("no network in tests"); }) as typeof fetch;
  const { clearCallPreflightCache } = await import("@/modules/calls/application/call-preflight");
  clearCallPreflightCache();
});
afterEach(() => { globalThis.fetch = realFetch; });

const BASE = "https://calls.example.test";

/** A 1-hour calling window that excludes the current hour (IST). */
function closedWindow(): [string, string] {
  const h = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Kolkata" }).format(new Date())) % 24;
  const start = (h + 2) % 24;
  return [String(start), String((start + 1) % 24 || 24)];
}

async function seed(opts: { allowed?: boolean; mode?: string; window?: [string, string]; extra?: Record<string, string> } = {}) {
  const { Agent } = await import("@/infrastructure/db/models/Agent");
  const { Setting } = await import("@/infrastructure/db/models/Setting");
  const agent = await Agent.create({ name: "Dental Co", status: "active" });
  const s: Record<string, string> = {
    callProvider: "Plivo",
    voiceProvider: "ElevenLabs",
    plivoAuthId: "MAXXXXXXXXXXXXXXXXXX",
    plivoAuthToken: "a".repeat(40),
    callerPhone: "+918000000000",
    elevenLabsAgentId: "agent_1",
    voiceApiKey: "xi-key-123456",
    callWindowStart: (opts.window ?? ["0", "24"])[0],
    callWindowEnd: (opts.window ?? ["0", "24"])[1],
    inboundAllowed: String(opts.allowed ?? true),
    inboundMode: opts.mode ?? "Always",
    ...opts.extra,
  };
  await Setting.insertMany(Object.entries(s).filter(([, v]) => v !== "").map(([key, value]) => ({ agentId: agent._id, key, value })));
  return String(agent._id);
}

async function ring(agentId: string, extra: Record<string, string> = {}) {
  const { answerInboundCall, inboundKey } = await import("@/modules/calls/application/inbound.service");
  return answerInboundCall({
    agentId, key: inboundKey(agentId), From: "919876543210", To: "918000000000", CallUUID: `uuid-${Math.random()}`, ...extra,
  }, BASE);
}

describe("incoming AI calls", () => {
  it("hangs up when the URL key is wrong (nobody can fake calls into a workspace)", async () => {
    const agentId = await seed();
    const { answerInboundCall } = await import("@/modules/calls/application/inbound.service");
    const { Call } = await import("@/infrastructure/db/models/Call");
    const xml = await answerInboundCall({ agentId, key: "wrong", From: "919876543210", To: "918000000000" }, BASE);
    expect(xml).toContain("<Hangup/>");
    expect(xml).not.toContain("<Stream");
    expect(await Call.countDocuments()).toBe(0);
  });

  it("answers with the AI: Stream XML, inbound Call, new lead from the caller's number", async () => {
    const agentId = await seed();
    const xml = await ring(agentId, { CallUUID: "uuid-1" });
    expect(xml).toContain("<Stream");
    expect(xml).toContain("wss://calls.example.test/ws/plivo?callId=");
    const { Call } = await import("@/infrastructure/db/models/Call");
    const { Lead } = await import("@/infrastructure/db/models/Lead");
    const call = await Call.findOne({ callUuid: "uuid-1" }).select("+aiPrompt +aiFirstMessage");
    expect(call?.direction).toBe("inbound");
    expect(call?.status).toBe("in_progress");
    expect(call?.from).toBe("919876543210");
    expect(call?.aiPrompt).toMatch(/CALLED US/);
    expect(call?.aiFirstMessage).toMatch(/thank you for calling/i);
    const lead = await Lead.findById(call?.leadId);
    expect(lead?.source).toBe("Inbound call");
    expect(lead?.phone).toBe("+919876543210");
  });

  it("Plivo retrying the answer URL doesn't start a second call", async () => {
    const agentId = await seed();
    await ring(agentId, { CallUUID: "uuid-same" });
    const again = await ring(agentId, { CallUUID: "uuid-same" });
    expect(again).toContain("<Stream");
    const { Call } = await import("@/infrastructure/db/models/Call");
    expect(await Call.countDocuments({ callUuid: "uuid-same" })).toBe(1);
  });

  it("finds an existing lead by the last 10 digits instead of making a duplicate", async () => {
    const agentId = await seed();
    const { Lead } = await import("@/infrastructure/db/models/Lead");
    const known = await Lead.create({ agentId, firstName: "Asha", lastName: "K", fullName: "Asha K", company: "Smile Clinic", phone: "098765 43210".replace(/\s/g, ""), source: "Google Maps" });
    await ring(agentId);
    expect(await Lead.countDocuments({ agentId })).toBe(1);
    const { Call } = await import("@/infrastructure/db/models/Call");
    const call = await Call.findOne({}).select("+aiPrompt");
    expect(String(call?.leadId)).toBe(String(known._id));
    expect(call?.aiPrompt).toMatch(/Smile Clinic/);
  });

  it("not allowed by the admin: speaks a message, records a missed call, no AI", async () => {
    const agentId = await seed({ allowed: false });
    const xml = await ring(agentId);
    expect(xml).toContain("<Speak");
    expect(xml).not.toContain("<Stream");
    const { Call } = await import("@/infrastructure/db/models/Call");
    const call = await Call.findOne({});
    expect(call?.status).toBe("canceled");
    expect(call?.active).toBe(false);
    expect(call?.error).toMatch(/aren't enabled/);
  });

  it("customer switched it Off: same - message + missed call", async () => {
    const agentId = await seed({ mode: "Off", extra: { inboundAfterHoursMessage: "We are on holiday." } });
    const xml = await ring(agentId);
    expect(xml).toContain("We are on holiday.");
    const { Call } = await import("@/infrastructure/db/models/Call");
    expect((await Call.findOne({}))?.error).toMatch(/switched off/);
  });

  it("business hours only + outside hours: closed message, missed call", async () => {
    const agentId = await seed({ mode: "Calling hours only", window: closedWindow() });
    const xml = await ring(agentId);
    expect(xml).toContain("closed right now");
    const { Call } = await import("@/infrastructure/db/models/Call");
    const call = await Call.findOne({});
    expect(call?.status).toBe("no_answer");
    expect(call?.error).toMatch(/outside business hours/);
  });

  it("\"Always\" answers even outside calling hours", async () => {
    const agentId = await seed({ mode: "Always", window: closedWindow() });
    expect(await ring(agentId)).toContain("<Stream");
  });

  it("AI side not running (voice bridge down): apology, missed call with the reason", async () => {
    const agentId = await seed();
    process.env.TELEPHONY_BRIDGE_ACTIVE = "0";
    const xml = await ring(agentId);
    expect(xml).toContain("<Speak");
    const { Call } = await import("@/infrastructure/db/models/Call");
    expect((await Call.findOne({}))?.error).toMatch(/couldn't answer/);
  });

  it("hidden caller: still answered, but no lead is made", async () => {
    const agentId = await seed();
    const xml = await ring(agentId, { From: "anonymous" });
    expect(xml).toContain("<Stream");
    const { Lead } = await import("@/infrastructure/db/models/Lead");
    expect(await Lead.countDocuments()).toBe(0);
  });

  it("same caller too many times in an hour: hang up (spam / redial loop)", async () => {
    const agentId = await seed({ allowed: false });
    for (let i = 0; i < 5; i++) await ring(agentId);
    const xml = await ring(agentId);
    expect(xml).toContain("<Hangup/>");
    expect(xml).not.toContain("<Speak");
  });

  it("an unpublished workspace doesn't answer", async () => {
    const agentId = await seed();
    const { Agent } = await import("@/infrastructure/db/models/Agent");
    await Agent.updateOne({ _id: agentId }, { $set: { status: "draft" } });
    const xml = await ring(agentId);
    expect(xml).not.toContain("<Stream");
  });

  it("the hang-up URL ends the inbound call by its CallUUID", async () => {
    const agentId = await seed();
    await ring(agentId, { CallUUID: "uuid-end" });
    const { endInboundCall, inboundKey } = await import("@/modules/calls/application/inbound.service");
    await endInboundCall({ agentId, key: inboundKey(agentId), CallUUID: "uuid-end", Duration: "42", BillDuration: "60", HangupCause: "NORMAL_CLEARING" });
    const { Call } = await import("@/infrastructure/db/models/Call");
    const call = await Call.findOne({ callUuid: "uuid-end" });
    expect(call?.active).toBe(false);
    expect(call?.endedAt).toBeTruthy();
  });

  it("the hang-up URL of another workspace can't end this call", async () => {
    const a = await seed();
    const b = await seed();
    await ring(a, { CallUUID: "uuid-x" });
    const { endInboundCall, inboundKey } = await import("@/modules/calls/application/inbound.service");
    await endInboundCall({ agentId: b, key: inboundKey(b), CallUUID: "uuid-x" });
    const { Call } = await import("@/infrastructure/db/models/Call");
    expect((await Call.findOne({ callUuid: "uuid-x" }))?.active).toBe(true);
  });
});

describe("customer's own number", () => {
  it("cleans up numbers and refuses the AI's own number", async () => {
    const agentId = await seed();
    const { validateOwnNumbers } = await import("@/modules/calls/application/inbound.service");
    expect(await validateOwnNumbers(agentId, "098765 43210, +91 98765-43210; 9123456789")).toEqual({ ok: true, value: "+919876543210, +919123456789" });
    const bad = await validateOwnNumbers(agentId, "+91 8000000000");
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toMatch(/already the AI's own number/);
  });

  it("one own number can't forward to two businesses", async () => {
    const a = await seed({ extra: { ownNumbers: "+919876543210" } });
    const b = await seed();
    const { validateOwnNumbers } = await import("@/modules/calls/application/inbound.service");
    const res = await validateOwnNumbers(b, "9876543210");
    expect(res.ok).toBe(false);
    expect(await validateOwnNumbers(a, "9876543210")).toMatchObject({ ok: true });
  });

  it("too many or half numbers are refused", async () => {
    const agentId = await seed();
    const { validateOwnNumbers } = await import("@/modules/calls/application/inbound.service");
    expect((await validateOwnNumbers(agentId, "1,2,3,4,5,6".split(",").map((d) => `98765432${d}0`).join(","))).ok).toBe(false);
    expect((await validateOwnNumbers(agentId, "12345")).ok).toBe(false);
  });

  it("a forwarded call notes which own number it came through", async () => {
    const agentId = await seed({ extra: { ownNumbers: "+919811111111" } });
    await ring(agentId, { CallUUID: "uuid-fwd", ForwardedFrom: "+91 98111 11111" });
    const { Call } = await import("@/infrastructure/db/models/Call");
    const call = await Call.findOne({ callUuid: "uuid-fwd" }).select("+aiPrompt");
    expect(call?.forwardedFrom).toBe("919811111111");
    expect(call?.aiPrompt).toMatch(/forwarded to you/);
  });

  it("reads the forwarding number from a SIP Diversion header too", async () => {
    const { forwardedNumber } = await import("@/modules/calls/application/inbound.service");
    expect(forwardedNumber({ "SIP-H-Diversion": "<sip:+919811111111@x>;reason=no-answer" })).toBe("919811111111");
    expect(forwardedNumber({})).toBeUndefined();
  });
});
