// @ts-nocheck - ported from Next App Router; tighten when this module is rewritten.
import { NextResponse } from "@/shared/http/next-response";
import { connectDB } from "@/infrastructure/db/connection";
import { authorizeSuperadmin } from "@/shared/auth/access-next";
import { clearAccountVoiceCache, getAccountVoices } from "@/modules/settings/application/voice-options.service";
import { getVoiceConfig } from "@/modules/settings/application/settings.service";
import { addLibraryVoiceToAccount } from "@/modules/calls/application/elevenlabs.service";

function toVoiceItem(v: Awaited<ReturnType<typeof getAccountVoices>>[number]) {
  return {
    id: v.voiceId,
    name: v.name,
    gender: v.gender,
    desc: [v.accent, v.description].filter(Boolean).join(", "),
    previewUrl: v.previewUrl,
    category: v.category,
    /** premade voices also speak live on a free plan; others fall back to their sample clip in previews */
    freePlanOk: v.category === "premade",
  };
}

/** GET ?agentId - every voice in that workspace's ElevenLabs account, for the admin's "voices the customer can pick". */
export async function GET(req: Request) {
  await connectDB();
  const auth = await authorizeSuperadmin(req);
  if (!auth.ok) return auth.response;
  const url = new URL(req.url);
  const agentId = url.searchParams.get("agentId");
  if (!agentId) return NextResponse.json({ error: "agentId required" }, { status: 400 });
  const fresh = url.searchParams.get("fresh") === "1";
  const voices = await getAccountVoices(agentId, fresh);
  return NextResponse.json({ voices: voices.map(toVoiceItem) });
}

/** POST { agentId, voiceId, publicOwnerId, voiceName? } - add a library voice to the workspace's ElevenLabs account. */
export async function POST(req: Request) {
  await connectDB();
  const auth = await authorizeSuperadmin(req);
  if (!auth.ok) return auth.response;
  const body = await req.json().catch(() => ({})) as {
    agentId?: string; voiceId?: string; publicOwnerId?: string; voiceName?: string;
  };
  if (!body.agentId || !body.voiceId || !body.publicOwnerId) {
    return NextResponse.json({ error: "agentId, voiceId, and publicOwnerId are required" }, { status: 400 });
  }
  const cfg = await getVoiceConfig(body.agentId);
  if (!cfg.elevenLabsApiKey) {
    return NextResponse.json({ error: "Save the ElevenLabs API key first." }, { status: 400 });
  }
  try {
    const addedId = await addLibraryVoiceToAccount(cfg.elevenLabsApiKey, body.voiceId, body.publicOwnerId, body.voiceName);
    clearAccountVoiceCache(cfg.elevenLabsApiKey);
    const voices = await getAccountVoices(body.agentId, true);
    const matched = voices.find((v) => v.voiceId === addedId);
    return NextResponse.json({
      id: addedId,
      name: body.voiceName || matched?.name || addedId,
      voice: matched ? toVoiceItem(matched) : null,
      voices: voices.map(toVoiceItem),
    });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Couldn't add voice" }, { status: 502 });
  }
}
