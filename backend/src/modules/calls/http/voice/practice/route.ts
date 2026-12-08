// @ts-nocheck - ported from Next App Router; tighten when this module is rewritten.
import { NextResponse } from "@/shared/http/next-response";
import { Types } from "mongoose";
import { connectDB } from "@/infrastructure/db/connection";
import { Lead } from "@/infrastructure/db/models/Lead";
import { authorizeWorkspace } from "@/shared/auth/access-next";
import { getVoiceConfig } from "@/modules/settings/application/settings.service";
import { buildCallInstructions } from "@/modules/calls/application/call-prompt";
import { getEffectiveVoice, isElevenLabsVoiceId } from "@/modules/settings/application/voice-options.service";

const SPEECH_LANG: Record<string, string> = { English: "en", Hindi: "hi", Hinglish: "hi" };

/**
 * POST { agentId, leadId? } - start a practice conversation in the browser with
 * the real ElevenLabs agent, briefed exactly as a phone call to this lead would
 * be (greeting, pitch, lead history). Nothing is dialed. Returns a one-time
 * signed URL so the ElevenLabs key never reaches the browser.
 */
export async function POST(req: Request) {
  await connectDB();
  const body = await req.json().catch(() => ({}));
  const access = await authorizeWorkspace(req, body.agentId);
  if (!access.ok) return access.response;

  const cfg = await getVoiceConfig(access.agentId);
  const isGemini = ["Google Gemini", "Gemini", ""].includes(cfg.voiceProvider || "");

  let lead = null;
  if (body.leadId) {
    if (!Types.ObjectId.isValid(body.leadId)) return NextResponse.json({ error: "Lead not found." }, { status: 404 });
    lead = await Lead.findOne({ _id: body.leadId, agentId: access.agentId });
    if (!lead) return NextResponse.json({ error: "Lead not found." }, { status: 404 });
  }

  const { prompt, firstMessage } = await buildCallInstructions(access.agentId, cfg, lead, lead?.phone || "");

  // The same voice the customer's AI voice card shows and phone calls use.
  const voice = await getEffectiveVoice(access.agentId);

  if (isGemini) {
    const geminiKey = cfg.geminiApiKey || process.env.GEMINI_API_KEY;
    if (!geminiKey) {
      return NextResponse.json({ error: "Google Gemini API key not configured (Settings → Voice Calls).", provider: "Google Gemini" }, { status: 400 });
    }
    return NextResponse.json({
      provider: "Google Gemini",
      greeting: firstMessage,
      prompt,
      voiceId: voice.voiceId,
      voiceName: voice.name,
      preview: { greeting: firstMessage, prompt, leadName: lead?.fullName || "Sample lead" },
    });
  }

  if (!cfg.elevenLabsApiKey || !cfg.elevenLabsAgentId) {
    return NextResponse.json({ error: "ElevenLabs isn't set up for this workspace (Settings → Voice Calls).", provider: "ElevenLabs" }, { status: 400 });
  }

  // Ensure ElevenLabs agent entity on ElevenLabs servers matches the selected voice
  if (isElevenLabsVoiceId(voice.voiceId) && voice.voiceId === cfg.voiceId) {
    await fetch(`https://api.elevenlabs.io/v1/convai/agents/${encodeURIComponent(cfg.elevenLabsAgentId)}`, {
      method: "PATCH",
      headers: { "xi-api-key": cfg.elevenLabsApiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ conversation_config: { tts: { voice_id: voice.voiceId } } }),
    }).catch(() => {});
  }

  const res = await fetch(
    `https://api.elevenlabs.io/v1/convai/conversation/get-signed-url?agent_id=${encodeURIComponent(cfg.elevenLabsAgentId)}`,
    { headers: { "xi-api-key": cfg.elevenLabsApiKey }, signal: AbortSignal.timeout(10000) },
  ).catch(() => null);
  const signed = res ? await res.json().catch(() => ({})) : {};
  if (!res?.ok || !signed.signed_url) {
    const reason = signed?.detail?.message || signed?.detail || `HTTP ${res?.status ?? "no answer"}`;
    return NextResponse.json({ error: `ElevenLabs refused to start a session: ${typeof reason === "string" ? reason : JSON.stringify(reason)}`, provider: "ElevenLabs" }, { status: 502 });
  }

  const company = lead?.company || lead?.fullName || "your business";
  const agentOverride: Record<string, unknown> = { prompt: { prompt } };
  const lang = SPEECH_LANG[cfg.callLanguage];
  if (lang) agentOverride.language = lang;

  // Do not send tts.voice_id in conversation_config_override - ElevenLabs rejects the
  // session when the agent's platform_settings don't allow that field. Voice is applied
  // on the agent above (PATCH) when it matches the workspace setting.
  return NextResponse.json({
    provider: "ElevenLabs",
    voiceId: voice.voiceId,
    voiceName: voice.name,
    signedUrl: signed.signed_url,
    // Same payload shape the phone bridge sends, so the practice run behaves like a real call.
    initiation: {
      type: "conversation_initiation_client_data",
      dynamic_variables: {
        greeting: firstMessage,
        company_name: company,
        lead_name: lead?.fullName || company,
        business_type: lead?.jobTitle || "business",
        location: lead?.location || "",
      },
      conversation_config_override: {
        agent: agentOverride,
      },
    },
    preview: { greeting: firstMessage, prompt, leadName: lead?.fullName || "Sample lead" },
  });
}
