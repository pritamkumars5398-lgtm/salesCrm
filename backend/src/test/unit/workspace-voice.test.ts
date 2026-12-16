import { afterEach, describe, expect, it, vi } from "vitest";
import { allowVoiceOverride, isElevenVoiceId } from "@/modules/calls/application/elevenlabs.service";

type Call = { url: string; method: string; body?: any };

function stubEleven(agent: any, patchStatus = 200) {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const method = init.method || "GET";
    calls.push({ url, method, body: init.body ? JSON.parse(String(init.body)) : undefined });
    const status = method === "PATCH" ? patchStatus : 200;
    return new Response(JSON.stringify(method === "PATCH" ? {} : agent), { status });
  }));
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe("each workspace keeps its own call voice", () => {
  it("tells a real ElevenLabs voice ID from a Gemini name", () => {
    expect(isElevenVoiceId("ch9J8IB6HKlEHQaWQFdk")).toBe(true);
    expect(isElevenVoiceId("Puck")).toBe(false);
    expect(isElevenVoiceId("")).toBe(false);
  });

  it("allows a per-call voice and pitch and keeps the agent's other overrides", async () => {
    const calls = stubEleven({
      platform_settings: { overrides: { custom_llm_extra_body: true, conversation_config_override: { agent: { first_message: true, prompt: { prompt: true } } } } },
    });
    const r = await allowVoiceOverride("key", "agent_one");
    expect(r.ok).toBe(true);
    const patch = calls.find((c) => c.method === "PATCH")!;
    const o = patch.body.platform_settings.overrides;
    expect(o.custom_llm_extra_body).toBe(true);
    expect(o.conversation_config_override.tts.voice_id).toBe(true);
    expect(o.conversation_config_override.tts.stability).toBe(true);
    expect(o.conversation_config_override.tts.similarity_boost).toBe(true);
    expect(o.conversation_config_override.tts.speed).toBe(true);
    expect(o.conversation_config_override.tts.model_id).toBe(true);
    expect(o.conversation_config_override.agent.prompt.prompt).toBe(true);
    expect(o.conversation_config_override.agent.language).toBe(true);
    // never touches the agent's own voice
    expect(patch.body.conversation_config).toBeUndefined();
  });

  it("does not change an agent that already allows voice+pitch, and remembers", async () => {
    const calls = stubEleven({
      platform_settings: {
        overrides: {
          conversation_config_override: {
            tts: { voice_id: true, stability: true, similarity_boost: true, speed: true, model_id: true },
          },
        },
      },
    });
    expect((await allowVoiceOverride("key", "agent_two")).ok).toBe(true);
    expect((await allowVoiceOverride("key", "agent_two")).ok).toBe(true);
    expect(calls.filter((c) => c.method === "PATCH")).toHaveLength(0);
    expect(calls).toHaveLength(1);
  });

  it("upgrades an agent that only allowed voice_id so pitch can be sent too", async () => {
    const calls = stubEleven({ platform_settings: { overrides: { conversation_config_override: { tts: { voice_id: true } } } } });
    expect((await allowVoiceOverride("key", "agent_upgrade")).ok).toBe(true);
    const patch = calls.find((c) => c.method === "PATCH")!;
    expect(patch.body.platform_settings.overrides.conversation_config_override.tts.stability).toBe(true);
  });

  it("reports when ElevenLabs refuses", async () => {
    stubEleven({ platform_settings: {} }, 403);
    const r = await allowVoiceOverride("key", "agent_three");
    expect(r.ok).toBe(false);
  });
});
