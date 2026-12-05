// @ts-nocheck — ported from Next App Router; tighten when this module is rewritten.
import { NextResponse } from "@/shared/http/next-response";
import { connectDB } from "@/infrastructure/db/connection";
import { Setting } from "@/infrastructure/db/models/Setting";
import { Lead } from "@/infrastructure/db/models/Lead";
import { placeAiCall } from "@/modules/calls/application/call.service";
import { authorizeWorkspace, deny } from "@/shared/auth/access-next";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const testNumber = body.testNumber;
    await connectDB();
    const access = await authorizeWorkspace(req, body.agentId, { minRole: "admin" });
    if (!access.ok) return access.response;
    if (!access.user.isSuperadmin) return deny(403, "Your admin sets this up for you.").response;
    const agentId = access.agentId;
    if (!testNumber) {
      return NextResponse.json({ error: "testNumber is required" }, { status: 400 });
    }
    
    // Fetch all voice/call settings for the agent
    const keys = [
      "callProvider", "callApiKey", "callerPhone", "plivoAuthId", "plivoAuthToken",
      "voiceProvider", "voiceApiKey", "voiceId", "elevenLabsAgentId",
      "callGreeting", "callScript", "callMaxDuration"
    ];
    const rows = await Setting.find({ agentId, key: { $in: keys } }).lean();
    const m: Record<string, string> = {};
    rows.forEach((r) => { m[r.key] = r.value; });

    const callProvider = m.callProvider || "Plivo";
    const callApiKey   = m.callApiKey || "";
    const callerPhone  = m.callerPhone || "";
    const voiceProvider = m.voiceProvider || "ElevenLabs";
    const voiceId       = m.voiceId || "ch9J8IB6HKlEHQaWQFdk";
    const callGreeting  = m.callGreeting || "Hi, this is a test call.";
    const callScript    = m.callScript || "Be a helpful assistant.";
    const maxDuration   = parseInt(m.callMaxDuration || "2", 10) || 2;

    const lead = body.leadId 
      ? await Lead.findById(body.leadId) 
      : await Lead.findOne({ agentId, phone: { $regex: String(testNumber).replace(/[^0-9]/g, "").slice(-10) } });

    if (callProvider === "Plivo" || callProvider === "ElevenLabs Conversational AI") {
      const result = await placeAiCall({ agentId, lead, toNumber: String(testNumber), isTest: true, req });
      if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
      return NextResponse.json({ success: true, callId: result.call?._id, provider: "Plivo" });
    }

    if (!callApiKey) {
      return NextResponse.json({ error: "Call API key (Vapi) is not configured in settings." }, { status: 400 });
    }

    if (!callerPhone) {
      return NextResponse.json({ error: "Caller Phone Number (Vapi Phone ID) is missing." }, { status: 400 });
    }

    if (callProvider === "Vapi.ai") {
      // Prepare voice config provider mapping
      let vapiVoiceProvider = "elevenlabs";
      if (voiceProvider.toLowerCase().includes("playht")) vapiVoiceProvider = "playht";
      if (voiceProvider.toLowerCase().includes("deepgram")) vapiVoiceProvider = "deepgram";

      // ElevenLabs pre-made voice IDs lookup mapping
      const PREMADE_VOICES: Record<string, string> = {
        rachel: "21m00Tcm4TlvDq8ikWAM",
        antoni: "ErXwobaYiN019PkySvjV",
        bella: "EXAVITQu4vr4xnSDxMaL",
        elli: "MF3mGyEYCl7XYW7LE5I9",
        josh: "TxGEqn7CgqZOUsJ96t4v",
        arnold: "VR6A4UBqgJJANC18DGxa",
        adam: "pNInz6obpgHs517UZAcT",
        dom: "AZnzlk1XvdvUeBnXmlld",
      };
      const resolvedVoiceId = PREMADE_VOICES[voiceId.toLowerCase().trim()] || voiceId;

      const payload = {
        phoneNumberId: callerPhone.trim(),
        customer: {
          number: testNumber.trim(),
        },
        assistant: {
          firstMessage: callGreeting,
          model: {
            provider: "openai",
            model: "gpt-4o-mini",
            messages: [
              {
                role: "system",
                content: callScript,
              },
            ],
          },
          voice: {
            provider: vapiVoiceProvider,
            voiceId: resolvedVoiceId,
          },
          maxDurationSeconds: Math.min(maxDuration, 2) * 60, // Limit test calls to max 2 mins
        },
      };

      const response = await fetch("https://api.vapi.ai/call/phone", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${callApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const errorText = await response.text();
        return NextResponse.json({ error: `Vapi API returned error: ${errorText}` }, { status: 502 });
      }

      const result = await response.json();
      return NextResponse.json({ success: true, call: result });
    }

    return NextResponse.json({ error: `Real calls for provider "${callProvider}" are not yet supported.` }, { status: 400 });

  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to trigger test call" }, { status: 500 });
  }
}
