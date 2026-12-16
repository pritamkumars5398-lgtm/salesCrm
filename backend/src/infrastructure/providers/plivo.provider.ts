/**
 * Plivo Voice Telephony Service
 * Author: Company Manager & AI Operations Lead
 * Company: DIFMO PRIVATE LIMITED
 */

export interface PlivoCallParams {
  to: string;
  answerUrl: string;
  from: string;
  authId: string;
  authToken: string;
  hangupUrl?: string;
  ringUrl?: string;
  /** hard cap on the call length, in seconds */
  timeLimitSec?: number;
  /** how long to ring before giving up, in seconds */
  ringTimeoutSec?: number;
  /** hang up automatically when an answering machine picks up */
  hangupOnMachine?: boolean;
}

export interface PlivoCallResult {
  success: boolean;
  message: string;
  requestUuid?: string;
  apiId?: string;
  error?: string;
}

const PLIVO_TIMEOUT_MS = 10000;

/**
 * Standardizes phone numbers to E.164 digits without '+' (e.g. 91XXXXXXXXXX).
 * Bare 10-digit and 0-prefixed 11-digit numbers are treated as Indian.
 */
export function formatPhoneNumber(phone: string): string {
  const trimmed = (phone || "").trim();
  let clean = trimmed.replace(/[^0-9]/g, "");
  // International "00" prefix is equivalent to "+"
  if (!trimmed.startsWith("+") && clean.startsWith("00")) clean = clean.slice(2);
  if (clean.length === 10) return `91${clean}`;
  if (clean.length === 11 && clean.startsWith("0")) return `91${clean.slice(1)}`;
  return clean;
}

/** Returns normalized digits, or null when the number can't be a dialable E.164 number. */
export function normalizeDialableNumber(phone: string | undefined | null): string | null {
  if (!phone) return null;
  const digits = formatPhoneNumber(phone);
  if (digits.length < 8 || digits.length > 15 || digits.startsWith("0")) return null;
  return digits;
}

function plivoHeaders(authId: string, authToken: string) {
  return {
    Authorization: `Basic ${Buffer.from(`${authId}:${authToken}`).toString("base64")}`,
    "Content-Type": "application/json",
  };
}

async function readPlivoBody(response: Response): Promise<Record<string, any>> {
  const text = await response.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { message: text.slice(0, 300) };
  }
}

/**
 * Initiates an outbound voice call via Plivo API
 */
export async function makePlivoCall(params: PlivoCallParams): Promise<PlivoCallResult> {
  if (!params.authId || !params.authToken) {
    throw new Error("Missing Plivo Auth ID or Auth Token. Please configure them in Settings -> Voice Calls or .env.");
  }

  const payload: Record<string, unknown> = {
    from: params.from,
    to: params.to,
    answer_url: params.answerUrl,
    answer_method: "GET",
  };
  if (params.hangupUrl) {
    payload.hangup_url = params.hangupUrl;
    payload.hangup_method = "POST";
  }
  if (params.ringUrl) {
    payload.ring_url = params.ringUrl;
    payload.ring_method = "POST";
  }
  if (params.timeLimitSec) payload.time_limit = params.timeLimitSec;
  if (params.ringTimeoutSec) payload.ring_timeout = params.ringTimeoutSec;
  if (params.hangupOnMachine) payload.machine_detection = "hangup";

  let response: Response;
  try {
    response = await fetch(`https://api.plivo.com/v1/Account/${params.authId}/Call/`, {
      method: "POST",
      headers: plivoHeaders(params.authId, params.authToken),
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(PLIVO_TIMEOUT_MS),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, message: `Could not reach Plivo: ${msg}`, error: msg };
  }

  const data = await readPlivoBody(response);

  if (!response.ok) {
    const message =
      response.status === 401 ? "Plivo rejected the credentials (check Auth ID / Auth Token)"
      : data.error || data.message || `Plivo returned HTTP ${response.status}`;
    return { success: false, message: String(message), error: JSON.stringify(data) };
  }

  return {
    success: true,
    message: data.message || "Call queued",
    requestUuid: Array.isArray(data.request_uuid) ? data.request_uuid[0] : data.request_uuid,
    apiId: data.api_id,
  };
}

/** Hangs up a live call (or cancels a ringing one). Treats "already ended" as success. */
export async function hangupPlivoCall(authId: string, authToken: string, callUuid: string): Promise<boolean> {
  try {
    const res = await fetch(`https://api.plivo.com/v1/Account/${authId}/Call/${callUuid}/`, {
      method: "DELETE",
      headers: plivoHeaders(authId, authToken),
      signal: AbortSignal.timeout(PLIVO_TIMEOUT_MS),
    });
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}

/** Cancels a call that hasn't been answered yet (queued/ringing), by its request UUID. */
export async function cancelPlivoRequest(authId: string, authToken: string, requestUuid: string): Promise<boolean> {
  try {
    const res = await fetch(`https://api.plivo.com/v1/Account/${authId}/Request/${requestUuid}/`, {
      method: "DELETE",
      headers: plivoHeaders(authId, authToken),
      signal: AbortSignal.timeout(PLIVO_TIMEOUT_MS),
    });
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Generates Plivo XML that records the session in the background (optional) and
 * opens a bidirectional mu-law 8kHz audio stream to the WebSocket bridge.
 * The ElevenLabs agent speaks the opening line, so no TTS greeting is played here.
 */
export function buildPlivoStreamXml(opts: {
  streamUrl: string;
  maxDurationSec: number;
  recordCallbackUrl?: string;
}): string {
  const record = opts.recordCallbackUrl
    ? `
    <Record action="${escapeXml(opts.recordCallbackUrl)}" method="POST" callbackUrl="${escapeXml(opts.recordCallbackUrl)}" callbackMethod="POST" recordSession="true" redirect="false" playBeep="false" fileFormat="mp3" maxLength="${opts.maxDurationSec}"/>`
    : "";
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>${record}
    <Stream bidirectional="true" keepCallAlive="true" contentType="audio/x-mulaw;rate=8000" streamTimeout="${opts.maxDurationSec}">${escapeXml(opts.streamUrl)}</Stream>
</Response>`;
}

/** Fallback XML when the AI bridge can't be used: speak a short message, then hang up. */
export function buildPlivoSpeakXml(text: string, language: "en-IN" | "hi-IN" = "en-IN"): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
    <Speak voice="Polly.Aditi" language="${language}">${escapeXml(text)}</Speak>
    <Hangup/>
</Response>`;
}

export function buildPlivoHangupXml(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
    <Hangup/>
</Response>`;
}

function plivoAuth(authId: string, authToken: string) {
  return `Basic ${Buffer.from(`${authId}:${authToken}`).toString("base64")}`;
}

async function plivoJson(authId: string, authToken: string, path: string, method: "GET" | "POST", body?: Record<string, string>) {
  const res = await fetch(`https://api.plivo.com/v1/Account/${authId}/${path}`, {
    method,
    headers: { Authorization: plivoAuth(authId, authToken), "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10_000),
  });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try { data = text ? JSON.parse(text) : {}; } catch { /* not JSON */ }
  return { ok: res.ok, status: res.status, data, text };
}

export interface PlivoNumberInfo {
  owned: boolean;
  voiceEnabled: boolean;
  appId: string | null;
  error?: string;
}

/** Is this number on the Plivo account, can it take calls, and which application answers it. */
export async function getPlivoNumber(authId: string, authToken: string, number: string): Promise<PlivoNumberInfo> {
  const n = normalizeDialableNumber(number);
  if (!n) return { owned: false, voiceEnabled: false, appId: null, error: "The AI's phone number isn't a valid number." };
  try {
    const r = await plivoJson(authId, authToken, `Number/${n}/`, "GET");
    if (r.status === 401 || r.status === 403) return { owned: false, voiceEnabled: false, appId: null, error: "Plivo refused the Auth ID / Auth Token." };
    if (r.status === 404) return { owned: false, voiceEnabled: false, appId: null, error: `+${n} isn't a number on this Plivo account. Rent it in Plivo first.` };
    if (!r.ok) return { owned: false, voiceEnabled: false, appId: null, error: `Plivo said ${r.status}.` };
    const app = String(r.data.application ?? "");
    const appId = app.match(/Application\/(\d+)/)?.[1] ?? null;
    return { owned: true, voiceEnabled: r.data.voice_enabled !== false, appId };
  } catch (err) {
    return { owned: false, voiceEnabled: false, appId: null, error: `Couldn't reach Plivo: ${err instanceof Error ? err.message : String(err)}` };
  }
}

/**
 * Point a Plivo number at our inbound answer/hang-up addresses: creates (or
 * updates) one Plivo Application per workspace and links the number to it.
 */
export async function connectPlivoInboundNumber(opts: {
  authId: string;
  authToken: string;
  number: string;
  appName: string;
  answerUrl: string;
  hangupUrl: string;
  existingAppId?: string | null;
}): Promise<{ ok: true; appId: string } | { ok: false; error: string }> {
  const n = normalizeDialableNumber(opts.number);
  if (!n) return { ok: false, error: "The AI's phone number isn't a valid number." };
  const info = await getPlivoNumber(opts.authId, opts.authToken, n);
  if (info.error) return { ok: false, error: info.error };
  if (!info.voiceEnabled) return { ok: false, error: `+${n} can't take voice calls on Plivo (voice is off for this number).` };

  const appBody = {
    app_name: opts.appName.slice(0, 60),
    answer_url: opts.answerUrl,
    answer_method: "POST",
    hangup_url: opts.hangupUrl,
    hangup_method: "POST",
  };
  try {
    let appId = opts.existingAppId || null;
    if (appId) {
      const upd = await plivoJson(opts.authId, opts.authToken, `Application/${appId}/`, "POST", appBody);
      if (upd.status === 404) appId = null; // deleted in Plivo: make a new one
      else if (!upd.ok) return { ok: false, error: `Plivo couldn't update the application (${upd.status}).` };
    }
    if (!appId) {
      const created = await plivoJson(opts.authId, opts.authToken, "Application/", "POST", appBody);
      appId = created.ok ? String(created.data.app_id ?? "") : "";
      if (!appId) return { ok: false, error: `Plivo couldn't create the application (${created.status}).` };
    }
    const link = await plivoJson(opts.authId, opts.authToken, `Number/${n}/`, "POST", { app_id: appId });
    if (!link.ok) return { ok: false, error: `Plivo couldn't link +${n} to the application (${link.status}).` };
    return { ok: true, appId };
  } catch (err) {
    return { ok: false, error: `Couldn't reach Plivo: ${err instanceof Error ? err.message : String(err)}` };
  }
}
