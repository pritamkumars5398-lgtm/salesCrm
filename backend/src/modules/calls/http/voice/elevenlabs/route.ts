// @ts-nocheck - ported from Next App Router; tighten when this module is rewritten.
import { shareAccountSetup } from "@/modules/settings/application/account-setup.service";
import { NextResponse } from "@/shared/http/next-response";
import { Types } from "mongoose";
import { connectDB } from "@/infrastructure/db/connection";
import { Setting } from "@/infrastructure/db/models/Setting";
import { getElevenTuning, getSettingsMap } from "@/modules/settings/application/settings.service";
import { platformEnv, pickPair } from "@/modules/settings/application/platform-credentials";
import { authorizeWorkspace, deny } from "@/shared/auth/access-next";
import { isMaskedValue } from "@/shared/lib/secret-settings";
import {
  checkElevenLabs, createElevenLabsAgent, fixElevenLabsAgent, syncAgentTuning,
} from "@/modules/calls/application/elevenlabs.service";

/**
 * Settings → Voice Calls → "Check & fix ElevenLabs".
 * POST { agentId, action: "check" | "select" | "fix" | "create", apiKey?, elevenAgentId? }
 * `apiKey` lets the user test a key typed in the form before saving it; any
 * action that changes the setup also saves that key so key + agent always match.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { action = "check" } = body as { action?: string };
  if (!body.agentId || !Types.ObjectId.isValid(body.agentId)) {
    return NextResponse.json({ error: "agentId required" }, { status: 400 });
  }

  await connectDB();
  const access = await authorizeWorkspace(req, body.agentId, { minRole: "admin" });
  if (!access.ok) return access.response;
  if (!access.user.isSuperadmin) return deny(403, "Your admin sets this up for you.").response;
  const agentId = access.agentId;
  const [saved, env] = await Promise.all([
    getSettingsMap(agentId, ["voiceApiKey", "elevenLabsAgentId", "callLanguage", "agentName"]),
    platformEnv(agentId),
  ]);
  // The form shows the stored key masked; a masked value means "use what's saved".
  const typedKey = typeof body.apiKey === "string" && !isMaskedValue(body.apiKey) ? body.apiKey.trim() : "";
  // Never mix: the saved agent with the platform key (or the other way round).
  const pair = pickPair({ key: saved.voiceApiKey, agent: saved.elevenLabsAgentId }, { key: "ELEVENLABS_API_KEY", agent: "ELEVENLABS_AGENT_ID" }, env);
  const apiKey = typedKey || pair.key;
  let elevenAgentId = String(body.elevenAgentId || (typedKey && pair.source === "platform" ? "" : pair.agent)).trim();
  const callLanguage = saved.callLanguage || "";

  const save = async (values: Record<string, string>) => {
    await Promise.all(Object.entries(values).map(([key, value]) =>
      Setting.updateOne({ agentId, key }, { $set: { value } }, { upsert: true })
    ));
    await shareAccountSetup(agentId, Object.keys(values));
  };
  const keyToSave: Record<string, string> = typedKey && typedKey !== saved.voiceApiKey ? { voiceApiKey: typedKey } : {};
  const tuning = await getElevenTuning(agentId);

  if (action === "select") {
    if (!elevenAgentId) return NextResponse.json({ error: "Pick an agent first." }, { status: 400 });
    await save({ ...keyToSave, elevenLabsAgentId: elevenAgentId });
    await syncAgentTuning(apiKey, elevenAgentId, tuning);
  } else if (action === "fix") {
    if (!elevenAgentId) return NextResponse.json({ error: "No ElevenLabs agent selected." }, { status: 400 });
    const r = await fixElevenLabsAgent(apiKey, elevenAgentId, callLanguage, tuning);
    if (!r.ok) return NextResponse.json({ error: `ElevenLabs: ${r.error}` }, { status: 502 });
    await save({ ...keyToSave, elevenLabsAgentId: elevenAgentId });
  } else if (action === "create") {
    const r = await createElevenLabsAgent(apiKey, `${saved.agentName || "CRM"} - phone agent`, callLanguage, undefined, tuning);
    if (!r.ok || !r.agentId) return NextResponse.json({ error: `ElevenLabs: ${r.error}` }, { status: 502 });
    elevenAgentId = r.agentId;
    await save({ ...keyToSave, elevenLabsAgentId: elevenAgentId });
  } else if (action !== "check") {
    return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
  }

  const check = await checkElevenLabs(apiKey, elevenAgentId, callLanguage);
  return NextResponse.json({ ...check, elevenAgentId, usingTypedKey: !!typedKey });
}
