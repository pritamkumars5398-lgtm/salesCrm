// @ts-nocheck - ported from Next App Router; tighten when this module is rewritten.
import { shareAccountSetup } from "@/modules/settings/application/account-setup.service";
import { NextResponse } from "@/shared/http/next-response";
import { connectDB } from "@/infrastructure/db/connection";
import { Setting } from "@/infrastructure/db/models/Setting";
import { resolveGroqModel } from "@/infrastructure/providers/llm.provider";
import { authorizeWorkspace } from "@/shared/auth/access-next";
import { canUsePlatformCredentials } from "@/modules/settings/application/platform-credentials";
import { isMaskedValue, isSecretSettingKey, maskSecretValue } from "@/shared/lib/secret-settings";
import { getElevenTuning, getPublicAppUrl, getVoiceConfig } from "@/modules/settings/application/settings.service";
import { allowVoiceOverride, syncAgentTuning } from "@/modules/calls/application/elevenlabs.service";
import { DEFAULT_PIPELINE_LABELS } from "@/shared/lib/constants/business-templates";
import { clearChannelStatusCache } from "@/modules/settings/application/channel-status.service";
import { HIDDEN_FROM_CUSTOMER_KEYS, isAdminOnlyKey } from "@/shared/lib/constants/admin-settings";
import { INBOUND_MODES, validateOwnNumbers } from "@/modules/calls/application/inbound.service";

/** Never writable through this route: billing is set by plans / superadmin only. */
const PROTECTED_KEYS = new Set(["plan", "custom_limits"]);
const MAX_VALUE_LENGTH = 20000;

export async function GET(req: Request) {
  await connectDB();
  const { searchParams } = new URL(req.url);
  const access = await authorizeWorkspace(req, searchParams.get("agentId"));
  if (!access.ok) return access.response;
  const agentId = access.agentId;

  const defaults: Record<string, string> = {
    llmProvider: "Groq (Llama 3)",
    llmModel: resolveGroqModel(process.env.GROQ_MODEL),
    callProvider: "Plivo",
    voiceProvider: "ElevenLabs",
    voiceId: "ch9J8IB6HKlEHQaWQFdk",
    sttProvider: "Deepgram",
    emailProvider: "SMTP",
    smtpHost: "smtp.gmail.com",
    smtpPort: "465",
    pipelineLabels: JSON.stringify(DEFAULT_PIPELINE_LABELS),
  };
  // Non-secret platform defaults (hosts, sender identity) are shown only to
  // organizations that actually run on the platform's accounts.
  if (await canUsePlatformCredentials(agentId)) {
    Object.assign(defaults, {
      plivoAuthId: process.env.PLIVO_AUTH_ID || "",
      callerPhone: process.env.PLIVO_FROM_NUMBER || "",
      elevenLabsAgentId: process.env.ELEVENLABS_AGENT_ID || "",
      smtpHost: process.env.SMTP_HOST || defaults.smtpHost,
      smtpPort: process.env.SMTP_PORT || defaults.smtpPort,
      smtpUser: process.env.SMTP_USER || "",
      smtpFrom: process.env.SMTP_USER || "",
      smtpFromName: process.env.SMTP_FROM_NAME || "",
    });
    // Platform secrets show as "set" (masked) so the UI knows they're configured.
    const platformSecrets: Record<string, string | undefined> = {
      llmApiKey: process.env.GROQ_API_KEY,
      plivoAuthToken: process.env.PLIVO_AUTH_TOKEN,
      callApiKey: process.env.PLIVO_AUTH_TOKEN,
      voiceApiKey: process.env.ELEVENLABS_API_KEY,
      smtpPass: process.env.SMTP_PASS,
      calendlyApiToken: process.env.CALENDLY_API_TOKEN,
      calendlyWebhookSecret: process.env.CALENDLY_WEBHOOK_SECRET,
    };
    for (const [key, value] of Object.entries(platformSecrets)) if (value) defaults[key] = maskSecretValue(value);
  }

  const settings = await Setting.find({ agentId }).lean();
  const map: Record<string, string> = { ...defaults };
  settings.forEach((s) => {
    if (PROTECTED_KEYS.has(s.key)) return;
    if (s.value !== undefined && s.value !== null && s.value !== "") {
      map[s.key] = isSecretSettingKey(s.key) ? maskSecretValue(s.value) : s.value;
    }
  });

  // Only the platform admin (superadmin) sees how a workspace is wired up. Customers -
  // owners included - never receive keys, passwords, provider or model names; the
  // Channels page shows them a plain configured / active status instead.
  if (!access.user.isSuperadmin) {
    for (const key of Object.keys(map)) {
      if (isSecretSettingKey(key) || HIDDEN_FROM_CUSTOMER_KEYS.has(key)) delete map[key];
    }
  }

  return NextResponse.json({
    ...map,
    // Used by admin UI to show copyable inbound webhook URLs (Meta / Twilio).
    publicAppUrl: getPublicAppUrl(req),
  });
}

// Basic settings keys that regular team members/users are permitted to customize
const MEMBER_ALLOWED_KEYS = new Set([
  "voiceId",
  "voiceProvider",
  "geminiVoiceModel",
  "callLanguage",
  "callGreeting",
  "agentName",
  "businessType",
  "industry",
  "leadLocation",
  "leadLocations",
  "targetCompanySize",
  "businessWebsite",
  "businessPhone",
  "followUpDays",
  "brandName",
  "aiPersonaName",
  "offerType",
  "offerSummary",
  "targetCustomer",
  "businessServices",
  "pricingInfo",
  "callGoal",
  "objectionHandling",
  "docLink",
  "customPrompt",
  "gmKeyword",
  "gmLocation",
  "linkedinKeyword",
  "linkedinLocation",
  "jdKeyword",
  "jdLocation",
]);

export async function POST(req: Request) {
  await connectDB();
  const body = await req.json().catch(() => ({})) as { agentId?: string; settings?: Record<string, unknown> };
  const access = await authorizeWorkspace(req, body.agentId);
  if (!access.ok) return access.response;
  const agentId = access.agentId;
  const isMember = !access.canManage && access.role === "member";
  const isPlatformAdmin = access.user.isSuperadmin;

  if (!body.settings || typeof body.settings !== "object") {
    return NextResponse.json({ error: "settings object required" }, { status: 400 });
  }

  const incoming: Record<string, string> = {};
  for (const [key, value] of Object.entries(body.settings)) {
    if (PROTECTED_KEYS.has(key) || !/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(key)) continue;
    // Members are restricted to basic settings (voice persona, script, business profile)
    if (isMember && !MEMBER_ALLOWED_KEYS.has(key)) continue;
    // Keys, providers, models and channel switches are set up by the platform admin only.
    if (!isPlatformAdmin && isAdminOnlyKey(key)) continue;
    if (isMaskedValue(value)) continue; // the browser sent back the mask: keep the stored secret
    const str = value === null || value === undefined ? "" : String(value);
    if (str.length > MAX_VALUE_LENGTH) {
      return NextResponse.json({ error: `"${key}" is too long.` }, { status: 400 });
    }
    incoming[key] = str;
  }

  // Incoming calls: check what the customer typed before saving.
  if (incoming.ownNumbers !== undefined) {
    const checked = await validateOwnNumbers(agentId, incoming.ownNumbers);
    if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 400 });
    incoming.ownNumbers = checked.value;
  }
  if (incoming.inboundMode !== undefined && !(INBOUND_MODES as string[]).includes(incoming.inboundMode)) {
    return NextResponse.json({ error: "Incoming calls must be Off, Always or Calling hours only." }, { status: 400 });
  }
  for (const k of ["inboundGreeting", "inboundAfterHoursMessage"]) {
    if (incoming[k] !== undefined && incoming[k].length > 400) {
      return NextResponse.json({ error: "Keep the incoming-call message under 400 characters (it's spoken on the phone)." }, { status: 400 });
    }
  }

  if (incoming.pipelineLabels !== undefined) {
    try {
      const parsed = JSON.parse(incoming.pipelineLabels);
      const clean: Record<string, string> = {};
      for (const stage of Object.keys(DEFAULT_PIPELINE_LABELS)) {
        const label = String(parsed?.[stage] ?? "").trim().slice(0, 30);
        clean[stage] = label || DEFAULT_PIPELINE_LABELS[stage as keyof typeof DEFAULT_PIPELINE_LABELS];
      }
      incoming.pipelineLabels = JSON.stringify(clean);
    } catch {
      return NextResponse.json({ error: "Pipeline stage names are invalid." }, { status: 400 });
    }
  }

  // Fetch current settings to detect actual changes
  const currentSettingsArray = await Setting.find({ agentId }).lean();
  const currentSettings: Record<string, string> = {};
  currentSettingsArray.forEach((s) => { currentSettings[s.key] = s.value; });

  // --- Auto-sync business profile to scrapers ONLY if values actually changed ---
  if (incoming.industry !== undefined && incoming.industry !== currentSettings.industry) {
    const kw = incoming.industry;
    incoming.gmKeyword = kw;
    incoming.linkedinKeyword = kw;
    incoming.jdKeyword = kw;
  }

  if (incoming.leadLocations !== undefined && incoming.leadLocations !== currentSettings.leadLocations) {
    let locString = "";
    try {
      const parsed = JSON.parse(incoming.leadLocations);
      if (Array.isArray(parsed)) {
        const activeLocs = parsed.filter((l: { active?: boolean }) => l.active).map((l: { name?: string }) => l.name);
        locString = activeLocs.join(", ");
      }
    } catch (e) {
      console.error("[Settings] invalid leadLocations JSON", e);
    }

    incoming.gmLocation = locString;
    incoming.linkedinLocation = locString;
    incoming.jdLocation = locString;
  }
  // ----------------------------------------------

  const ops = Object.entries(incoming).map(([key, value]) => ({
    updateOne: {
      filter: { agentId, key },
      update: { $set: { value } },
      upsert: true,
    },
  }));
  if (ops.length) await Setting.bulkWrite(ops);
  if (ops.length) clearChannelStatusCache(agentId);
  // One key setup per account: the same keys go to every workspace.
  if (ops.length && isPlatformAdmin) await shareAccountSetup(agentId, Object.keys(incoming));

  // If voiceId or ElevenLabs agent/key changed for an ElevenLabs workspace, sync voice & DB tuning to ElevenLabs
  const provider = incoming.voiceProvider || currentSettings.voiceProvider || "ElevenLabs";
  if (provider !== "Google Gemini" && provider !== "Gemini" && (incoming.voiceId || incoming.elevenLabsAgentId || incoming.voiceApiKey)) {
    const voiceCfg = await getVoiceConfig(agentId);
    const apiKey = voiceCfg.elevenLabsApiKey;
    const elevenAgentId = voiceCfg.elevenLabsAgentId;
    if (apiKey && elevenAgentId) {
      // The voice is this workspace's own: it goes with each call, not onto the shared agent.
      if (incoming.voiceId || incoming.elevenLabsAgentId || incoming.voiceApiKey) {
        await allowVoiceOverride(apiKey, elevenAgentId)
          .then((r) => { if (!r.ok) console.error("[Settings] couldn't allow per-call voice:", r.error); })
          .catch((e) => console.error("[Settings] ElevenLabs voice override error:", e));
      }
      if (incoming.elevenLabsAgentId || incoming.voiceApiKey) {
        await getElevenTuning(agentId)
          .then((tuning) => syncAgentTuning(apiKey, elevenAgentId, tuning))
          .catch((e) => console.error("[Settings] ElevenLabs tuning sync error:", e));
      }
    }
  }

  return NextResponse.json({ success: true });
}
