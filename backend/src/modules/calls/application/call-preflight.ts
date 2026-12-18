import { Agent } from "@/infrastructure/db/models/Agent";
import { getVoiceConfig, VoiceConfig } from "@/modules/settings/application/settings.service";
import { normalizeDialableNumber } from "@/infrastructure/providers/plivo.provider";
import { hasCreditsFor } from "@/shared/lib/usage-check";
import { getPricingConfig } from "@/modules/billing/application/pricing-config.service";
import {
  automatedCallWindowError,
  callSlots,
  getPublicAppUrl,
  getVoiceSetupError,
  isBridgeRunning,
} from "@/modules/calls/application/call.service";

/**
 * "Is everything ready to call?" - run ONCE before an automated batch dials anyone
 * (Call leads, Start outreach, Sync + contact, campaign resume).
 *
 * - "ready": dial.
 * - "stop":  something is broken (ElevenLabs/Gemini, Plivo, bridge, credits, workspace).
 *            Dial nobody, leave leads untouched, show `reason`.
 * - "wait":  nothing is broken, it just isn't allowed now (outside calling hours,
 *            all lines busy). Try again on the next run.
 */
export type CallPreflightState = "ready" | "stop" | "wait";

export interface CallPreflightCheck {
  name: string;
  ok: boolean;
  detail?: string;
}

export interface CallPreflightResult {
  state: CallPreflightState;
  reason?: string;
  checks: CallPreflightCheck[];
}

/** Live provider checks are cached so a 1-minute scheduler doesn't hit ElevenLabs/Plivo every tick. */
const LIVE_OK_TTL_MS = 3 * 60 * 1000;
const LIVE_FAIL_TTL_MS = 60 * 1000;
const LIVE_TIMEOUT_MS = 10_000;
const liveCache = new Map<string, { at: number; error: string | null }>();

/** Test hook. */
export function clearCallPreflightCache() {
  liveCache.clear();
}

async function cachedLive(key: string, run: () => Promise<string | null>): Promise<string | null> {
  const hit = liveCache.get(key);
  if (hit) {
    const ttl = hit.error ? LIVE_FAIL_TTL_MS : LIVE_OK_TTL_MS;
    if (Date.now() - hit.at < ttl) return hit.error;
  }
  const error = await run().catch((err: unknown) => `could not be reached (${err instanceof Error ? err.message : String(err)})`);
  liveCache.set(key, { at: Date.now(), error });
  return error;
}

function apiMessage(body: unknown, status: number): string {
  const b = body as { detail?: unknown; error?: unknown; message?: unknown } | null;
  const raw = b?.detail ?? b?.error ?? b?.message;
  const text =
    typeof raw === "string" ? raw
    : raw && typeof raw === "object" && typeof (raw as { message?: unknown }).message === "string" ? (raw as { message: string }).message
    : raw ? JSON.stringify(raw)
    : "";
  return text ? `${text} (HTTP ${status})` : `HTTP ${status}`;
}

/** Same call the telephony bridge makes to start a session - if this fails, every call would fail. */
async function checkElevenLabs(cfg: VoiceConfig): Promise<string | null> {
  return cachedLive(`el:${cfg.elevenLabsAgentId}:${cfg.elevenLabsApiKey.slice(-6)}`, async () => {
    const res = await fetch(
      `https://api.elevenlabs.io/v1/convai/conversation/get-signed-url?agent_id=${encodeURIComponent(cfg.elevenLabsAgentId)}`,
      { headers: { "xi-api-key": cfg.elevenLabsApiKey }, signal: AbortSignal.timeout(LIVE_TIMEOUT_MS) },
    );
    const body = await res.json().catch(() => null);
    if (res.status === 404) {
      // The agent ID isn't in the account this key belongs to (deleted, or keys from two accounts).
      return `agent ${cfg.elevenLabsAgentId} is missing or deleted in the ElevenLabs account of the key ending …${cfg.elevenLabsApiKey.slice(-4)} (${apiMessage(body, res.status)}). Use an agent from that same account, or press "Check & fix ElevenLabs".`;
    }
    if (!res.ok || !(body as { signed_url?: string } | null)?.signed_url) {
      return `refused to start a call session: ${apiMessage(body, res.status)}`;
    }
    // Quota: only readable when the key has user access; skip quietly when it doesn't.
    const sub = await fetch("https://api.elevenlabs.io/v1/user/subscription", {
      headers: { "xi-api-key": cfg.elevenLabsApiKey },
      signal: AbortSignal.timeout(LIVE_TIMEOUT_MS),
    }).catch(() => null);
    if (sub?.ok) {
      const s = (await sub.json().catch(() => null)) as { character_count?: number; character_limit?: number } | null;
      if (s && typeof s.character_count === "number" && typeof s.character_limit === "number" && s.character_limit > 0 && s.character_count >= s.character_limit) {
        return `monthly quota is used up (${s.character_count}/${s.character_limit}).`;
      }
    }
    return null;
  });
}

async function checkGemini(cfg: VoiceConfig): Promise<string | null> {
  return cachedLive(`gm:${cfg.geminiApiKey.slice(-6)}`, async () => {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=1&key=${encodeURIComponent(cfg.geminiApiKey)}`, {
      signal: AbortSignal.timeout(LIVE_TIMEOUT_MS),
    });
    if (res.ok) return null;
    return `API key was refused: ${apiMessage(await res.json().catch(() => null), res.status)}`;
  });
}

async function checkPlivo(cfg: VoiceConfig): Promise<string | null> {
  return cachedLive(`pl:${cfg.plivoAuthId}`, async () => {
    const auth = Buffer.from(`${cfg.plivoAuthId}:${cfg.plivoAuthToken}`).toString("base64");
    const res = await fetch(`https://api.plivo.com/v1/Account/${encodeURIComponent(cfg.plivoAuthId)}/`, {
      headers: { Authorization: `Basic ${auth}` },
      signal: AbortSignal.timeout(LIVE_TIMEOUT_MS),
    });
    if (res.status === 401 || res.status === 403) return "Auth ID / Auth Token were refused.";
    if (!res.ok) return `account check failed (HTTP ${res.status}).`;
    const body = (await res.json().catch(() => null)) as { cash_credits?: string } | null;
    const cash = body?.cash_credits !== undefined ? Number(body.cash_credits) : NaN;
    if (Number.isFinite(cash) && cash <= 0) return "account balance is empty - top up Plivo.";
    return null;
  });
}

/**
 * The AI voice check on its own (cached): run before any single call so a broken
 * agent or key stops it before the lead's phone rings.
 */
export async function liveVoiceError(cfg: VoiceConfig): Promise<string | null> {
  if (cfg.voiceProvider === "Google Gemini") {
    const e = await checkGemini(cfg);
    return e ? `Gemini: ${e}` : null;
  }
  const e = await checkElevenLabs(cfg);
  return e ? `ElevenLabs: ${e}` : null;
}

/**
 * Check everything a batch of AI calls needs, cheapest first. Stops at the first
 * blocking problem so the reason shown is the one to fix.
 */
export async function callPreflight(
  agentId: string,
  opts: { live?: boolean; ignoreAgentStatus?: boolean; needLine?: boolean; skipHours?: boolean } = {},
): Promise<CallPreflightResult> {
  const { live = true, ignoreAgentStatus = false, needLine = true, skipHours = false } = opts;
  const checks: CallPreflightCheck[] = [];
  const stop = (name: string, reason: string): CallPreflightResult => {
    checks.push({ name, ok: false, detail: reason });
    return { state: "stop", reason, checks };
  };
  const wait = (name: string, reason: string): CallPreflightResult => {
    checks.push({ name, ok: false, detail: reason });
    return { state: "wait", reason, checks };
  };

  const agent = await Agent.findById(agentId).select("status deletedAt").lean();
  if (!agent || (agent as { deletedAt?: Date | null }).deletedAt) return stop("Workspace", "Workspace no longer exists.");
  if (!ignoreAgentStatus && agent.status === "inactive") return stop("Workspace", "Workspace is not live - publish it first.");
  checks.push({ name: "Workspace", ok: true });

  const setupError = await getVoiceSetupError(agentId);
  if (setupError) return stop("Voice set-up", setupError);
  checks.push({ name: "Voice set-up", ok: true });

  const cfg = await getVoiceConfig(agentId);
  if (!normalizeDialableNumber(cfg.callerPhone)) {
    return stop("Caller number", "Caller Phone Number (your Plivo number) is missing or invalid (Settings → Voice Calls).");
  }
  checks.push({ name: "Caller number", ok: true });

  if (!getPublicAppUrl()) return stop("Callback address", "No public URL for call callbacks - set PUBLIC_APP_URL.");
  if (!isBridgeRunning()) return stop("Call bridge", "The call bridge isn't running, so answered calls would hear silence.");
  checks.push({ name: "Call bridge", ok: true });

  if (!(await hasCreditsFor(agentId, "callsMade", 1))) {
    const pricing = await getPricingConfig();
    const rate = pricing.creditRates.callMinute ?? 20;
    return stop("Credits", `Not enough credits for an AI call (need ${rate} credits / minute). Buy credits or upgrade your plan.`);
  }
  checks.push({ name: "Credits", ok: true });

  if (!skipHours) {
    const windowError = automatedCallWindowError(cfg);
    if (windowError) return wait("Calling hours", windowError);
    checks.push({ name: "Calling hours", ok: true });
  }

  if (live) {
    const plivoError = await checkPlivo(cfg);
    if (plivoError) return stop("Plivo", `Plivo: ${plivoError}`);
    checks.push({ name: "Plivo", ok: true });

    if (cfg.voiceProvider === "Google Gemini") {
      const geminiError = await checkGemini(cfg);
      if (geminiError) return stop("Gemini voice", `Gemini: ${geminiError}`);
      checks.push({ name: "Gemini voice", ok: true });
    } else {
      const elError = await checkElevenLabs(cfg);
      if (elError) return stop("ElevenLabs", `ElevenLabs: ${elError}`);
      checks.push({ name: "ElevenLabs", ok: true });
    }
  }

  if (needLine) {
    const slots = await callSlots(agentId);
    if (slots.live >= slots.max) return wait("Free line", `All ${slots.max} call line(s) are busy right now.`);
    checks.push({ name: "Free line", ok: true });
  }

  return { state: "ready", checks };
}
