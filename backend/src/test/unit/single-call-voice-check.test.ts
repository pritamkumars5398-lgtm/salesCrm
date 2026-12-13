import { afterEach, describe, expect, it, vi } from "vitest";
import { clearCallPreflightCache, liveVoiceError } from "@/modules/calls/application/call-preflight";

afterEach(() => { vi.unstubAllGlobals(); clearCallPreflightCache(); });

const cfg = (over: Record<string, unknown> = {}) => ({
  voiceProvider: "ElevenLabs", elevenLabsApiKey: "sk_live_abcd1234", elevenLabsAgentId: "agent_gone", geminiApiKey: "", ...over,
}) as never;

describe("AI voice is checked before a single call rings the lead", () => {
  it("agent not in the key's account: clear stop reason naming the agent and key ending", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ detail: { message: "Document not found" } }), { status: 404 })));
    const e = await liveVoiceError(cfg());
    expect(e).toMatch(/^ElevenLabs: agent agent_gone is missing or deleted/);
    expect(e).toContain("…1234");
  });

  it("working agent: no error", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      new Response(JSON.stringify(String(url).includes("signed-url") ? { signed_url: "wss://x" } : {}), { status: 200 })));
    expect(await liveVoiceError(cfg({ elevenLabsAgentId: "agent_ok" }))).toBeNull();
  });
});
