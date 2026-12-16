import { Setting } from "@/infrastructure/db/models/Setting";
import { platformEnv, pickPair } from "@/modules/settings/application/platform-credentials";
import { DEFAULT_ELEVEN_TUNING, type ElevenTuning } from "@/modules/calls/application/elevenlabs.service";

/** Load a set of settings keys for an agent as a plain map. */
export async function getSettingsMap(agentId: string, keys: string[]): Promise<Record<string, string>> {
  const rows = await Setting.find({ agentId, key: { $in: keys } }).lean();
  const m: Record<string, string> = {};
  rows.forEach((r) => { m[r.key] = r.value; });
  return m;
}

export interface LLMConfig {
  apiKey: string;
  model: string;
  provider: string;
}

export async function getLLMConfig(agentId: string): Promise<LLMConfig | null> {
  const [m, env] = await Promise.all([
    getSettingsMap(agentId, ["llmApiKey", "llmModel", "llmProvider"]),
    platformEnv(agentId),
  ]);
  const apiKey = m.llmApiKey || env("GROQ_API_KEY");
  if (!apiKey) return null;
  return {
    apiKey,
    model: m.llmModel || process.env.GROQ_MODEL || "",
    provider: m.llmProvider || "Groq (Llama 3)",
  };
}

export interface VoiceConfig {
  callProvider: string;
  voiceProvider: string;
  voiceId: string;
  geminiApiKey: string;
  geminiVoiceModel: string;
  plivoAuthId: string;
  plivoAuthToken: string;
  /** raw configured caller number; validated by the call service */
  callerPhone: string;
  elevenLabsAgentId: string;
  elevenLabsApiKey: string;
  /** raw values - empty when not configured, so the ElevenLabs agent's own config applies */
  callScript: string;
  callGreeting: string;
  maxDurationMin: number;
  /** calling hours in 24h server time; null when not configured */
  windowStartHour: number | null;
  windowEndHour: number | null;
  recordCalls: boolean;
  hangupOnVoicemail: boolean;
  /** "Hindi" | "Hinglish" | "English", or "" to keep the ElevenLabs agent's language */
  callLanguage: string;
  /** how many automated (sequence/campaign) calls may be live at once */
  maxConcurrentCalls: number;
}

/** Plivo auth tokens are 40 letters/digits. */
export function isPlivoToken(value: string | undefined): boolean {
  return /^[A-Za-z0-9]{40}$/.test(value || "");
}

function parseHour(v: string | undefined): number | null {
  if (v === undefined || v === null || String(v).trim() === "") return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 24 ? n : null;
}

export async function getVoiceConfig(agentId: string): Promise<VoiceConfig> {
  const env = await platformEnv(agentId);
  const m = await getSettingsMap(agentId, [
    "callProvider", "voiceProvider", "voiceId", "geminiApiKey", "geminiVoiceModel",
    "plivoAuthId", "plivoAuthToken", "callApiKey", "callerPhone",
    "elevenLabsAgentId", "voiceApiKey", "callScript", "callGreeting", "callMaxDuration",
    "callWindowStart", "callWindowEnd", "callRecording", "callVoicemailDetection", "callLanguage", "callConcurrency",
  ]);
  const concurrency = parseInt(m.callConcurrency || "", 10);
  const provider = m.callProvider || "Plivo";
  const voiceProvider = m.voiceProvider || "Google Gemini";
  const maxDuration = parseInt(m.callMaxDuration || "", 10);
  const eleven = pickPair(
    { key: m.voiceApiKey, agent: m.elevenLabsAgentId },
    { key: "ELEVENLABS_API_KEY", agent: "ELEVENLABS_AGENT_ID" },
    env,
  );
  // callApiKey held the Plivo token before plivoAuthToken existed. Only trust it when it
  // looks like one - the same field also holds Vapi keys (UUIDs), which Plivo rejects.
  const plivo = pickPair(
    { id: m.plivoAuthId, token: m.plivoAuthToken || (provider === "Plivo" && isPlivoToken(m.callApiKey) ? m.callApiKey : "") },
    { id: "PLIVO_AUTH_ID", token: "PLIVO_AUTH_TOKEN" },
    env,
  );
  return {
    callProvider: provider,
    voiceProvider,
    voiceId: m.voiceId || (voiceProvider === "Google Gemini" ? "Puck" : "ch9J8IB6HKlEHQaWQFdk"),
    geminiApiKey: (m.geminiApiKey || env("GEMINI_API_KEY")).trim(),
    geminiVoiceModel: m.geminiVoiceModel || "gemini-2.5-flash-native-audio-preview-12-2025",
    plivoAuthId: plivo.id,
    plivoAuthToken: plivo.token,
    // Own Plivo account = own number; the platform's number only with the platform's account.
    callerPhone: m.callerPhone || (plivo.source === "platform" ? env("PLIVO_FROM_NUMBER") : ""),
    elevenLabsAgentId: eleven.agent,
    elevenLabsApiKey: eleven.key,
    callScript: (m.callScript || "").trim(),
    callGreeting: (m.callGreeting || "").trim(),
    maxDurationMin: Number.isFinite(maxDuration) && maxDuration > 0 ? Math.min(maxDuration, 60) : 5,
    windowStartHour: parseHour(m.callWindowStart),
    windowEndHour: parseHour(m.callWindowEnd),
    recordCalls: (m.callRecording || "On") !== "Off",
    hangupOnVoicemail: (m.callVoicemailDetection || "Off") !== "Off",
    callLanguage: ["Hindi", "Hinglish", "English"].includes(m.callLanguage) ? m.callLanguage : "",
    // Unset = 3 calls at once (the admin can set 1 to dial strictly one by one).
    maxConcurrentCalls: Number.isFinite(concurrency) && concurrency > 0 ? Math.min(concurrency, 10) : 3,
  };
}

export interface WhatsAppConfig {
  provider: string;
  apiKey: string;
  sessionId: string;
  twilioPhoneNumber?: string;
}

export async function getWhatsAppConfig(agentId: string): Promise<WhatsAppConfig | null> {
  const m = await getSettingsMap(agentId, ["waProvider", "waApiKey", "waSessionId", "twilioPhoneNumber"]);
  if (!m.waApiKey || !m.waSessionId) return null;
  return {
    provider: m.waProvider || "WireWeb",
    apiKey: m.waApiKey,
    sessionId: m.waSessionId,
    twilioPhoneNumber: m.twilioPhoneNumber,
  };
}

const TUNING_KEYS = ["elevenLlm", "elevenTemperature", "elevenTtsModel", "elevenSpeed", "elevenStability", "elevenSimilarity", "elevenNaturalVoice"] as const;

function numOr(raw: string | undefined, fallback: number, lo: number, hi: number): number {
  if (raw === undefined || raw === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
}

/** Workspace ElevenLabs voice & brain tuning stored in MongoDB, falling back to DEFAULT_ELEVEN_TUNING. */
export async function getElevenTuning(agentId: string): Promise<ElevenTuning> {
  const m = await getSettingsMap(agentId, [...TUNING_KEYS]);
  return {
    llm: m.elevenLlm || DEFAULT_ELEVEN_TUNING.llm,
    temperature: numOr(m.elevenTemperature, DEFAULT_ELEVEN_TUNING.temperature, 0, 1),
    ttsModel: m.elevenTtsModel || DEFAULT_ELEVEN_TUNING.ttsModel,
    speed: numOr(m.elevenSpeed, DEFAULT_ELEVEN_TUNING.speed, 0.7, 1.2),
    stability: numOr(m.elevenStability, DEFAULT_ELEVEN_TUNING.stability, 0, 1),
    similarity: numOr(m.elevenSimilarity, DEFAULT_ELEVEN_TUNING.similarity, 0, 1),
    naturalVoice: m.elevenNaturalVoice === "true",
  };
}

/** Save per-workspace ElevenLabs voice & brain tuning in MongoDB so switching accounts keeps it. */
export async function saveElevenTuning(agentId: string, patch: Partial<ElevenTuning>): Promise<ElevenTuning> {
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const pairs: [string, string][] = [];
  if (typeof patch.llm === "string" && patch.llm.trim()) pairs.push(["elevenLlm", patch.llm.trim()]);
  if (typeof patch.temperature === "number" && Number.isFinite(patch.temperature)) {
    pairs.push(["elevenTemperature", String(clamp(patch.temperature, 0, 1))]);
  }
  if (typeof patch.ttsModel === "string" && patch.ttsModel.trim()) pairs.push(["elevenTtsModel", patch.ttsModel.trim()]);
  if (typeof patch.speed === "number" && Number.isFinite(patch.speed)) {
    pairs.push(["elevenSpeed", String(clamp(patch.speed, 0.7, 1.2))]);
  }
  if (typeof patch.stability === "number" && Number.isFinite(patch.stability)) {
    pairs.push(["elevenStability", String(clamp(patch.stability, 0, 1))]);
  }
  if (typeof patch.similarity === "number" && Number.isFinite(patch.similarity)) {
    pairs.push(["elevenSimilarity", String(clamp(patch.similarity, 0, 1))]);
  }
  if (typeof patch.naturalVoice === "boolean") {
    pairs.push(["elevenNaturalVoice", patch.naturalVoice ? "true" : "false"]);
  }
  if (pairs.length) {
    await Setting.bulkWrite(
      pairs.map(([key, value]) => ({
        updateOne: { filter: { agentId, key }, update: { $set: { value } }, upsert: true },
      })),
    );
    const { shareAccountSetup } = await import("@/modules/settings/application/account-setup.service");
    await shareAccountSetup(agentId, pairs.map(([k]) => k));
  }
  return getElevenTuning(agentId);
}

/** Public base URL for webhooks / callbacks (ngrok in local dev). */
export function getPublicAppUrl(req?: Request): string {
  const publicUrl = (process.env.PUBLIC_APP_URL || process.env.NGROK_URL || "").replace(/\/$/, "");
  if (publicUrl) return publicUrl;
  return getAppBaseUrl(req);
}

/** Canonical base URL for links embedded in outgoing messages. */
export function getAppBaseUrl(req?: Request): string {
  const publicUrl = (process.env.PUBLIC_APP_URL || process.env.NGROK_URL || "").replace(/\/$/, "");
  // Prefer the tunnel URL in local/dev so copied webhook links are reachable.
  if (publicUrl) return publicUrl;
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  if (req) {
    const proto = req.headers.get("x-forwarded-proto") || "http";
    const host = req.headers.get("host") || "localhost:3000";
    return `${proto}://${host}`;
  }
  return "http://localhost:3000";
}
