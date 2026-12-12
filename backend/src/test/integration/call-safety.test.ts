import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { startTestMongo, stopTestMongo, clearDatabase } from "../mongo";

// Imports are mocked so "sync" never talks to Apify.
const fullSync = vi.fn();
vi.mock("@/modules/scrapers/application/apify.service", () => ({
  runFullSync: (...args: unknown[]) => fullSync(...args),
}));

const realFetch = globalThis.fetch;

beforeAll(async () => {
  await startTestMongo();
}, 60_000);

afterAll(async () => {
  globalThis.fetch = realFetch;
  await stopTestMongo();
}, 60_000);

beforeEach(async () => {
  await clearDatabase();
  fullSync.mockReset();
  process.env.TELEPHONY_BRIDGE_ACTIVE = "1";
  process.env.PUBLIC_APP_URL = "https://calls.example.test";
  const { clearCallPreflightCache } = await import("@/modules/calls/application/call-preflight");
  clearCallPreflightCache();
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

/** Fake ElevenLabs + Plivo. `eleven` decides whether ElevenLabs starts a session. */
function fakeProviders(opts: { eleven: boolean; plivo?: boolean }) {
  const calls: string[] = [];
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    if (url.includes("api.elevenlabs.io") && url.includes("signed")) {
      return opts.eleven
        ? new Response(JSON.stringify({ signed_url: "wss://x" }), { status: 200 })
        : new Response(JSON.stringify({ detail: { message: "Invalid API key" } }), { status: 401 });
    }
    if (url.includes("api.elevenlabs.io/v1/user/subscription")) {
      return new Response(JSON.stringify({ character_count: 1, character_limit: 100 }), { status: 200 });
    }
    if (url.includes("api.plivo.com") && !url.includes("/Call/")) {
      return opts.plivo === false
        ? new Response("{}", { status: 401 })
        : new Response(JSON.stringify({ cash_credits: "10.0" }), { status: 200 });
    }
    throw new Error(`unexpected fetch ${url}`);
  }) as typeof fetch;
  return calls;
}

async function seedWorkspace(window: [string, string] = ["0", "24"]) {
  const { Agent } = await import("@/infrastructure/db/models/Agent");
  const { Setting } = await import("@/infrastructure/db/models/Setting");
  const agent = await Agent.create({ name: "WS", status: "active" });
  const settings: Record<string, string> = {
    callProvider: "Plivo",
    voiceProvider: "ElevenLabs",
    plivoAuthId: "MAXXXXXXXXXXXXXXXXXX",
    plivoAuthToken: "a".repeat(40),
    callerPhone: "+918000000000",
    elevenLabsAgentId: "agent_1",
    voiceApiKey: "xi-key-123456",
    callWindowStart: window[0],
    callWindowEnd: window[1],
  };
  await Setting.insertMany(Object.entries(settings).map(([key, value]) => ({ agentId: agent._id, key, value })));
  return String(agent._id);
}

async function seedLeads(agentId: string, n: number, extra: Record<string, unknown> = {}) {
  const { Lead } = await import("@/infrastructure/db/models/Lead");
  const rows = Array.from({ length: n }, (_, i) => ({
    agentId,
    firstName: "Lead", lastName: String(i), fullName: `Lead ${i}`,
    phone: `+9190000000${String(i).padStart(2, "0")}`,
    source: "Google Maps",
    ...extra,
  }));
  return (await Lead.insertMany(rows)).map((l) => String(l._id));
}

describe("call pre-flight", () => {
  it("stops with the ElevenLabs reason when ElevenLabs refuses, before any dial", async () => {
    const agentId = await seedWorkspace();
    const calls = fakeProviders({ eleven: false });
    const { callPreflight } = await import("@/modules/calls/application/call-preflight");
    const res = await callPreflight(agentId);
    expect(res.state).toBe("stop");
    expect(res.reason).toMatch(/ElevenLabs: .*Invalid API key/);
    expect(calls.some((u) => u.includes("/Call/"))).toBe(false);
  });

  it("stops when Plivo refuses the account", async () => {
    const agentId = await seedWorkspace();
    fakeProviders({ eleven: true, plivo: false });
    const { callPreflight } = await import("@/modules/calls/application/call-preflight");
    const res = await callPreflight(agentId);
    expect(res.state).toBe("stop");
    expect(res.reason).toMatch(/Plivo/);
  });

  it("waits (not fails) outside calling hours", async () => {
    // A window that has already closed, whatever the hour: 0:00-0:00 is "no window",
    // so use a 1-hour window that excludes now.
    const h = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Kolkata" }).format(new Date())) % 24;
    const start = (h + 2) % 24;
    const agentId = await seedWorkspace([String(start), String((start + 1) % 24 || 24)]);
    fakeProviders({ eleven: true });
    const { callPreflight } = await import("@/modules/calls/application/call-preflight");
    const res = await callPreflight(agentId);
    expect(res.state).toBe("wait");
    expect(res.reason).toMatch(/Outside calling hours/);
  });

  it("is ready when everything answers", async () => {
    const agentId = await seedWorkspace();
    fakeProviders({ eleven: true });
    const { callPreflight } = await import("@/modules/calls/application/call-preflight");
    const res = await callPreflight(agentId);
    expect(res.state).toBe("ready");
    expect(res.checks.map((c) => c.name)).toEqual(
      expect.arrayContaining(["Voice set-up", "Plivo", "ElevenLabs", "Calling hours", "Credits"]),
    );
  });
});

describe("schedules", () => {
  it("Call leads: ElevenLabs down -> Not started, nobody dialled", async () => {
    const agentId = await seedWorkspace();
    await seedLeads(agentId, 3);
    fakeProviders({ eleven: false });
    const { executeCronJob } = await import("@/modules/crons/application/cron.service");
    const { Call } = await import("@/infrastructure/db/models/Call");
    const res = await executeCronJob({ agentId, action: "call_leads", batchSize: 10 }, "https://calls.example.test");
    expect(res.ok).toBe(false);
    expect(res.stopped).toBe(true);
    expect(res.detail).toMatch(/^Not started - ElevenLabs/);
    expect(await Call.countDocuments({})).toBe(0);
  });

  it("Sync lead sources (sync only) contacts no one", async () => {
    const agentId = await seedWorkspace();
    const ids = await seedLeads(agentId, 6);
    fullSync.mockResolvedValue({ imported: 6, importedIds: ids, notes: [] });
    const { executeCronJob } = await import("@/modules/crons/application/cron.service");
    const { Campaign } = await import("@/infrastructure/db/models/Campaign");
    const res = await executeCronJob({ agentId, action: "sync_apify", batchSize: 10 }, "https://x");
    expect(res.detail).toMatch(/Imported 6 new leads\. No one contacted/);
    expect(res.campaignId).toBeUndefined();
    expect(await Campaign.countDocuments({})).toBe(0);
  });

  it("Sync + contact: contacts only the leads just imported, not older ones", async () => {
    const agentId = await seedWorkspace();
    const older = await seedLeads(agentId, 4, { createdAt: new Date(Date.now() + 60_000) }); // newest by date
    const imported = await seedLeads(agentId, 6);
    fullSync.mockResolvedValue({ imported: 6, importedIds: imported, notes: [] });
    const { Sequence } = await import("@/infrastructure/db/models/Sequence");
    await Sequence.create({ agentId, name: "Call first", steps: [{ order: 1, channel: "call", dayOffset: 1, sendTime: "10:00" }] });
    fakeProviders({ eleven: false });
    const { executeCronJob } = await import("@/modules/crons/application/cron.service");
    const { Campaign } = await import("@/infrastructure/db/models/Campaign");
    const res = await executeCronJob({ agentId, action: "sync_and_contact", batchSize: 10 }, "https://x");
    const campaign = await Campaign.findById(res.campaignId).lean();
    expect(campaign?.leadIds.map(String).sort()).toEqual([...imported].sort());
    expect(campaign?.leadIds.map(String)).not.toEqual(expect.arrayContaining([older[0]]));
    // ElevenLabs is down in this test, so nothing is dialled and the leads stay new.
    expect(res.stopped).toBe(true);
    expect(res.detail).toMatch(/Not started - ElevenLabs/);
    expect(campaign?.status).toBe("stopped");
    const { Lead } = await import("@/infrastructure/db/models/Lead");
    const { Call } = await import("@/infrastructure/db/models/Call");
    expect(await Call.countDocuments({})).toBe(0);
    expect(await Lead.countDocuments({ _id: { $in: imported }, status: "new", outreachStatus: "none" })).toBe(6);
  });

  it("one run per schedule at a time", async () => {
    const agentId = await seedWorkspace();
    const { CronJob } = await import("@/infrastructure/db/models/CronJob");
    const { CronRun } = await import("@/infrastructure/db/models/CronRun");
    const job = await CronJob.create({ agentId, name: "s", cronExpression: "*/5 * * * *", action: "sync_apify" });
    await CronRun.create({ jobId: job._id, agentId, trigger: "schedule", status: "running", startedAt: new Date() });
    const { runCronJob } = await import("@/modules/crons/application/cron.service");
    const res = await runCronJob(job.toObject(), "https://x", "manual");
    expect(res.detail).toMatch(/Skipped - the previous run/);
    expect(fullSync).not.toHaveBeenCalled();
  });

  it("a run stuck after a restart is marked Interrupted", async () => {
    const agentId = await seedWorkspace();
    fullSync.mockResolvedValue({ imported: 0, importedIds: [], notes: [] });
    const { CronJob } = await import("@/infrastructure/db/models/CronJob");
    const { CronRun } = await import("@/infrastructure/db/models/CronRun");
    const job = await CronJob.create({ agentId, name: "s", cronExpression: "*/5 * * * *", action: "sync_apify" });
    const old = await CronRun.create({ jobId: job._id, agentId, trigger: "schedule", status: "running", startedAt: new Date(Date.now() - 2 * 60 * 60 * 1000) });
    const { runCronJob } = await import("@/modules/crons/application/cron.service");
    await runCronJob(job.toObject(), "https://x", "manual");
    const stale = await CronRun.findById(old._id).lean();
    expect(stale?.status).toBe("failed");
    expect(stale?.detail).toMatch(/Interrupted/);
  });
});

describe("a dialled lead is not 'Contacted' until someone answers", () => {
  async function endCall(status: string, error?: string) {
    const agentId = await seedWorkspace();
    const { Lead } = await import("@/infrastructure/db/models/Lead");
    const { Call } = await import("@/infrastructure/db/models/Call");
    const [leadId] = await seedLeads(agentId, 1, {
      status: "in_outreach", pipelineStage: "new", outreachStatus: "sent", lastContactedAt: new Date(), outreachAttempts: 1,
    });
    const call = await Call.create({
      agentId, leadId, mode: "ai", provider: "plivo", to: "919000000000", from: "918000000000",
      status, active: false, token: `t-${status}-${Math.random()}`, transcript: [], ...(error ? { error } : {}),
    });
    const { finalizeCall } = await import("@/modules/calls/application/call.service");
    await finalizeCall(String(call._id));
    return Lead.findById(leadId).lean();
  }

  it("busy -> back to new, still on 24 h cooldown", async () => {
    const lead = await endCall("busy");
    expect(lead?.status).toBe("new");
    expect(lead?.pipelineStage).toBe("new");
    expect(lead?.lastContactedAt).toBeTruthy();
  });

  it("our side failed (ElevenLabs) -> back to new, no cooldown, attempt not counted", async () => {
    const lead = await endCall("failed", "ElevenLabs session failed: quota");
    expect(lead?.status).toBe("new");
    expect(lead?.lastContactedAt).toBeFalsy();
    expect(lead?.outreachAttempts).toBe(0);
  });

  it("answered -> Contacted", async () => {
    const lead = await endCall("completed");
    expect(lead?.pipelineStage).toBe("contacted");
  });
});

describe("schedule run: live panel + owner emails", () => {
  it("live list shows a running run and what it is doing", async () => {
    const agentId = await seedWorkspace();
    const { CronJob } = await import("@/infrastructure/db/models/CronJob");
    const { CronRun } = await import("@/infrastructure/db/models/CronRun");
    const job = await CronJob.create({ agentId, name: "Morning calls", cronExpression: "0 10 * * *", action: "call_leads" });
    await CronRun.create({
      jobId: job._id, agentId, trigger: "schedule", status: "running", startedAt: new Date(), detail: "Dialing 1/2…",
      items: [
        { name: "Asha", contact: "+919000000001", state: "working", what: "Dialing…", channel: "call" },
        { name: "Ravi", contact: "+919000000002", state: "queued", what: "Waiting to dial", channel: "call" },
      ],
    });
    // An old finished run must not show.
    await CronRun.create({ jobId: job._id, agentId, trigger: "schedule", status: "done", startedAt: new Date(Date.now() - 3600_000), finishedAt: new Date(Date.now() - 3600_000) });
    const { listLiveRuns } = await import("@/modules/crons/application/cron-runs.service");
    const live = await listLiveRuns(agentId);
    expect(live).toHaveLength(1);
    expect(live[0].jobName).toBe("Morning calls");
    expect(live[0].live).toBe(true);
    expect(live[0].doing).toBe("Dialing… Asha");
    expect(live[0].leads.map((l) => l.state)).toEqual(["working", "queued"]);
  });

  it("start and finish emails say what happened, in plain words", async () => {
    const agentId = await seedWorkspace();
    const { buildScheduleRunEmail } = await import("@/modules/messaging/application/schedule-alert.service");
    const start = await buildScheduleRunEmail({
      agentId, jobName: "5-min sync", action: "sync_and_contact", trigger: "schedule", phase: "start", startedAt: new Date(),
    });
    expect(start.subject).toMatch(/Schedule started: 5-min sync/);
    expect(start.body).toMatch(/Sync, then contact new leads/);

    const done = await buildScheduleRunEmail({
      agentId, jobName: "5-min sync", action: "call_leads", trigger: "manual", phase: "finish", status: "stopped",
      detail: "Not started - ElevenLabs: Invalid API key", startedAt: new Date(Date.now() - 5000), finishedAt: new Date(),
      leads: [{ name: "Asha", contact: "+919000000001", state: "not_reached", what: "Call Busy" }],
    });
    expect(done.subject).toMatch(/Schedule stopped: 5-min sync/);
    expect(done.body).toMatch(/What it did: Not started - The AI voice isn't working/);
    expect(done.body).toMatch(/Technical details \(for support\): Not started - ElevenLabs: Invalid API key/);
    expect(done.body).toMatch(/Asha \(\+919000000001\): Not reached - Call Busy/);
  });

  it("emails are on by default (owner) and can be switched off", async () => {
    const agentId = await seedWorkspace();
    const { Setting } = await import("@/infrastructure/db/models/Setting");
    await Setting.create({ agentId, key: "ownerAlertEmail", value: "boss@example.com" });
    const { scheduleAlertRecipients } = await import("@/modules/messaging/application/schedule-alert.service");
    expect(await scheduleAlertRecipients(agentId)).toEqual(["boss@example.com"]);
    await Setting.create({ agentId, key: "ownerScheduleAlerts", value: "Off" });
    expect(await scheduleAlertRecipients(agentId)).toEqual([]);
  });
});
