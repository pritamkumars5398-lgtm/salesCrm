import { NextResponse } from "@/shared/http/next-response";
import { connectDB } from "@/infrastructure/db/connection";
import { Setting } from "@/infrastructure/db/models/Setting";
import { authorizeWorkspace } from "@/shared/auth/access-next";
import { connectPlivoInboundNumber, getPlivoNumber, normalizeDialableNumber } from "@/infrastructure/providers/plivo.provider";
import { getVoiceConfig, getSettingsMap } from "@/modules/settings/application/settings.service";
import { getPublicAppUrl, automatedCallWindowError } from "@/modules/calls/application/call.service";
import { getInboundSettings, inboundUrls } from "@/modules/calls/application/inbound.service";
import { callPreflight } from "@/modules/calls/application/call-preflight";

/**
 * GET  /api/calls/inbound-setup?agentId=  -> what's set, what's missing, forwarding codes.
 * POST /api/calls/inbound-setup {agentId}  -> platform admin only: point the Plivo number at us.
 */
export async function GET(req: Request) {
  await connectDB();
  const url = new URL(req.url);
  const access = await authorizeWorkspace(req, url.searchParams.get("agentId"));
  if (!access.ok) return access.response;
  const agentId = access.agentId;
  const isAdmin = !!access.user.isSuperadmin;

  const [cfg, inbound, extra] = await Promise.all([
    getVoiceConfig(agentId), getInboundSettings(agentId), getSettingsMap(agentId, ["plivoInboundAppId"]),
  ]);
  const line = normalizeDialableNumber(cfg.callerPhone);
  const base = getPublicAppUrl(req);
  const urls = base ? inboundUrls(agentId, base) : null;

  const problems: string[] = [];
  if (!inbound.allowed) problems.push("Incoming calls aren't enabled for this workspace yet (ask your platform admin).");
  if (!line) problems.push("No AI phone number is set up yet.");
  if (!base) problems.push("The server has no public address (PUBLIC_APP_URL), so Plivo can't reach it.");
  if (inbound.allowed && !extra.plivoInboundAppId) problems.push("The number isn't connected to incoming calls yet (admin: press Connect number).");
  const pre = await callPreflight(agentId, { live: false, needLine: false, skipHours: true }).catch(() => null);
  if (pre && pre.state === "stop" && pre.reason) problems.push(pre.reason);

  // Live Plivo check only for the admin (it shows account details).
  let plivo: { owned: boolean; voiceEnabled: boolean; linked: boolean; error?: string } | null = null;
  if (isAdmin && line && cfg.plivoAuthId && cfg.plivoAuthToken) {
    const info = await getPlivoNumber(cfg.plivoAuthId, cfg.plivoAuthToken, line);
    plivo = { owned: info.owned, voiceEnabled: info.voiceEnabled, linked: !!info.appId && info.appId === extra.plivoInboundAppId, error: info.error };
    if (info.owned && extra.plivoInboundAppId && info.appId !== extra.plivoInboundAppId) {
      problems.push("The number is now linked to another Plivo application - press Connect number again.");
    }
  }

  return NextResponse.json({
    allowed: inbound.allowed,
    mode: inbound.mode,
    aiNumber: line ? `+${line}` : null,
    ownNumbers: inbound.ownNumbers.map((n) => `+${n}`),
    connected: !!extra.plivoInboundAppId,
    hoursNow: automatedCallWindowError(cfg) ? "closed" : "open",
    ready: inbound.allowed && inbound.mode !== "Off" && problems.length === 0,
    problems,
    urls: isAdmin ? urls : null,
    plivo,
    // Indian GSM/VoLTE call-forwarding codes (dial on the customer's own phone).
    forwarding: line ? {
      always: `**21*+${line}#`,
      noAnswer: `**61*+${line}#`,
      busy: `**67*+${line}#`,
      unreachable: `**62*+${line}#`,
      allOff: "##002#",
    } : null,
  });
}

export async function POST(req: Request) {
  await connectDB();
  const body = await req.json().catch(() => ({})) as { agentId?: string };
  const access = await authorizeWorkspace(req, body.agentId);
  if (!access.ok) return access.response;
  if (!access.user.isSuperadmin) return NextResponse.json({ error: "Only the platform admin can connect a number." }, { status: 403 });
  const agentId = access.agentId;

  const [cfg, inbound, extra] = await Promise.all([
    getVoiceConfig(agentId), getInboundSettings(agentId), getSettingsMap(agentId, ["plivoInboundAppId"]),
  ]);
  if (!inbound.allowed) return NextResponse.json({ error: "Turn on \"Incoming AI calls allowed\" and Save first." }, { status: 400 });
  if (!cfg.plivoAuthId || !cfg.plivoAuthToken) return NextResponse.json({ error: "Add the Plivo Auth ID and Auth Token first." }, { status: 400 });
  const line = normalizeDialableNumber(cfg.callerPhone);
  if (!line) return NextResponse.json({ error: "Add the AI phone number first." }, { status: 400 });
  const base = getPublicAppUrl(req);
  if (!base || /localhost|127\.0\.0\.1/.test(base)) {
    return NextResponse.json({ error: "Set PUBLIC_APP_URL to the live https address first - Plivo can't reach localhost." }, { status: 400 });
  }
  const urls = inboundUrls(agentId, base);
  const result = await connectPlivoInboundNumber({
    authId: cfg.plivoAuthId,
    authToken: cfg.plivoAuthToken,
    number: line,
    appName: `SalesOS inbound ${agentId}`,
    answerUrl: urls.answerUrl,
    hangupUrl: urls.hangupUrl,
    existingAppId: extra.plivoInboundAppId || null,
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  await Setting.findOneAndUpdate({ agentId, key: "plivoInboundAppId" }, { $set: { value: result.appId } }, { upsert: true });
  return NextResponse.json({ ok: true, message: `+${line} now rings the AI. Test it by calling the number.` });
}
