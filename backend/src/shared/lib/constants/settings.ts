/**
 * Backend copy of the settings cards. The web app renders these with Tabler icons;
 * the server only needs the field lists, so each icon is just its name here.
 */
const IconBrain = "IconBrain";
const IconBrandWhatsapp = "IconBrandWhatsapp";
const IconPhone = "IconPhone";
const IconMail = "IconMail";
const IconMessage = "IconMessage";
const IconBuilding = "IconBuilding";
const IconCalendar = "IconCalendar";
const IconTarget = "IconTarget";
const IconListDetails = "IconListDetails";
const IconUsersGroup = "IconUsersGroup";
const IconBook = "IconBook";
const IconUsers = "IconUsers";
const IconKey = "IconKey";

export interface SettingsField {
  label: string;
  key: string;
  type?: string;
  placeholder?: string;
  hint?: string;
  options?: string[];
}

export interface SettingsCard {
  key: string;
  title: string;
  description: string;
  Icon: string;
  iconBg: string;
  iconColor: string;
  togglable?: boolean;
  fields: SettingsField[];
}

export const GENERAL_CARDS: SettingsCard[] = [
  {
    key: "profile",
    title: "Business Profile",
    description: "Your business type & lead targeting",
    Icon: IconBuilding,
    iconBg: "rgba(16,185,129,0.1)",
    iconColor: "#10b981",
    fields: [
      { label: "Agent Name", key: "agentName", placeholder: "e.g. Sales Agent 1", hint: "The name of this workspace/agent" },
      { label: "Business Type", key: "businessType", placeholder: "", options: ["B2B SaaS", "E-commerce", "Real Estate", "Consulting / Agency", "Finance", "Healthcare", "Recruitment", "Other"] },
      { label: "Industry", key: "industry", placeholder: "e.g. Technology, Retail, Education...", hint: "Helps AI tailor messaging tone" },
      { label: "Target Location of Leads", key: "leadLocation", placeholder: "e.g. India, USA, Global, Mumbai...", hint: "City, country or region" },
      { label: "Target Company Size", key: "targetCompanySize", placeholder: "", options: ["Any", "1-10 (Micro)", "11-50 (Small)", "51-200 (Mid-market)", "201-1000 (Growth)", "1000+ (Enterprise)"] },
      { label: "Business Website", key: "businessWebsite", placeholder: "https://yourwebsite.com", hint: "Used by AI in responses" },
      { label: "Business Phone", key: "businessPhone", placeholder: "+91 xxxxx xxxxx", hint: "Used by AI in responses" },
      { label: "Follow-up Limit (Days/Messages)", key: "followUpDays", options: ["3", "Disabled", "1", "2", "4", "5", "6", "7"], hint: "Automatically follow up daily if lead doesn't reply" },
      { label: "Lead is interested", key: "ownerInterestAlerts", options: ["On", "Off"], hint: "Alert on interest from a call, WhatsApp or email - at most one email per lead a day" },
      { label: "Meeting booked", key: "ownerMeetingAlerts", options: ["On", "Off"], hint: "When a meeting is booked in the app or via Calendly" },
      { label: "Lead replied", key: "ownerReplyAlerts", options: ["On", "Off"], hint: "Any reply that isn't already flagged as interested" },
      { label: "Missed / unanswered call", key: "ownerMissedCallAlerts", options: ["On", "Off"], hint: "When a lead doesn't pick up or the line is busy" },
      { label: "Lead said not interested", key: "ownerNotInterestedAlerts", options: ["On", "Off"], hint: "On a call or when they click Not interested in an email" },
      { label: "Schedule started / finished", key: "ownerScheduleAlerts", options: ["On", "Off"], hint: "An email when a schedule starts, and when it ends with what it did for each lead" },
      { label: "Someone called your number", key: "ownerInboundCallAlerts", options: ["On", "Off"], hint: "An email when a caller rings, and when a call is missed" },
      { label: "Send alerts to", key: "ownerAlertEmail", placeholder: "you@yourbusiness.com", hint: "Leave empty to use the account owner's login email. Add several addresses in Business setup." },
    ],
  },
  {
    key: "playbook",
    title: "AI Sales Playbook",
    description: "What this business sells & how the AI pitches it",
    Icon: IconTarget,
    iconBg: "rgba(139,92,246,0.1)",
    iconColor: "#8b5cf6",
    fields: [
      { label: "Brand name the AI uses", key: "brandName", placeholder: "e.g. Difmo, HotelEase, SchoolDesk", hint: "How the AI introduces your company. Each workspace can sell under its own brand." },
      { label: "AI agent's name", key: "aiPersonaName", placeholder: "Priya", hint: "Used on calls and in messages" },
      { label: "What you sell", key: "offerType", placeholder: "", options: ["Services", "Software product", "Physical product", "Other"] },
      { label: "What we offer (one or two lines)", key: "offerSummary", type: "textarea", placeholder: "e.g. Cloud hotel management software - bookings, room status, OTA sync and billing in one place.", hint: "Required to publish. The AI only ever pitches what's written here and below - never another workspace's offer." },
      { label: "Who we sell to", key: "targetCustomer", placeholder: "e.g. Owners and managers of 10-100 room hotels", hint: "Helps the AI talk the customer's language" },
      { label: "Products / services / features in detail", key: "businessServices", type: "textarea", placeholder: "List what you offer, key features and benefits...", hint: "The AI picks the 2-3 points that matter most to each lead" },
      { label: "Pricing the AI may share", key: "pricingInfo", type: "textarea", placeholder: "e.g. Plans start at ₹2,999/month. Free 14-day trial. Leave empty to never quote prices.", hint: "Empty = the AI never quotes a price and offers to have the team share it" },
      { label: "Goal of every conversation", key: "callGoal", placeholder: "e.g. Book a 20-minute product demo", hint: "What the AI steers calls, emails and replies towards" },
      { label: "Common objections & answers", key: "objectionHandling", type: "textarea", placeholder: "\"Too expensive\" → it pays for itself by... \n\"We use Excel\" → ...", hint: "How to answer pushback" },
      { label: "Brochure / details link", key: "docLink", placeholder: "https://yourwebsite.com/brochure.pdf", hint: "Shared with leads who ask for details" },
      { label: "Extra AI rules", key: "customPrompt", type: "textarea", placeholder: "e.g. Never promise delivery dates. Always mention the free trial.", hint: "Rules the AI follows in every message and call" },
    ],
  },
];

/** Workspace setup pages with their own editors (no simple form fields). */
export const WORKSPACE_CARDS: SettingsCard[] = [
  { key: "fields", title: "Lead fields & pipeline", description: "What you track about each lead", Icon: IconListDetails, iconBg: "rgba(14,165,233,0.1)", iconColor: "#0ea5e9", fields: [] },
  { key: "groups", title: "Lead groups", description: "Segments, manual or by rules", Icon: IconUsersGroup, iconBg: "rgba(236,72,153,0.1)", iconColor: "#ec4899", fields: [] },
  { key: "knowledge", title: "Knowledge base", description: "Docs & FAQs the AI answers from", Icon: IconBook, iconBg: "rgba(245,158,11,0.1)", iconColor: "#f59e0b", fields: [] },
  { key: "keys", title: "API keys & usage", description: "Is every connection working?", Icon: IconKey, iconBg: "rgba(99,102,241,0.1)", iconColor: "#6366f1", fields: [] },
  { key: "team", title: "Team & workspaces", description: "Members, roles, business lines", Icon: IconUsers, iconBg: "rgba(16,185,129,0.1)", iconColor: "#10b981", fields: [] },
];

export const INTEGRATION_CARDS: SettingsCard[] = [
  {
    key: "llm",
    title: "AI Brain",
    description: "Language model & API credentials",
    Icon: IconBrain,
    iconBg: "rgba(223,42,42,0.1)",
    iconColor: "#df2a2a",
    fields: [
      { label: "Provider", key: "llmProvider", placeholder: "", options: ["Groq (Llama 3)", "GPT-4o (OpenAI)", "Claude (Anthropic)", "Gemini 1.5 Pro"], hint: "Model used for all AI responses" },
      { label: "LLM API Key (Groq/OpenAI)", key: "llmApiKey", type: "password", placeholder: "Enter your Groq or OpenAI API key...", hint: "Stored encrypted, never exposed" },
      { label: "Model Name / ID", key: "llmModel", placeholder: "openai/gpt-oss-120b", hint: "Groq: openai/gpt-oss-120b (default), qwen/qwen3.8-27b · OpenAI: gpt-4o-mini, gpt-4o" },
    ],
  },
  {
    key: "whatsapp",
    title: "WhatsApp",
    description: "Send & receive WhatsApp messages",
    Icon: IconBrandWhatsapp,
    iconBg: "rgba(34,201,122,0.1)",
    iconColor: "#22c97a",
    togglable: true,
    fields: [
      { label: "Provider", key: "waProvider", placeholder: "", options: ["WireWeb", "Meta Cloud API", "Twilio"] },
      { label: "API Key / Access Token", key: "waApiKey", type: "password", placeholder: "Enter API Key or Access Token" },
      { label: "Session ID / Phone Number ID", key: "waSessionId", placeholder: "Enter Session ID or Phone Number ID" },
      { label: "WhatsApp Number (Twilio)", key: "twilioPhoneNumber", placeholder: "e.g. +14154239886", hint: "Your Twilio Sender Number (Sandbox or Production)" },
      { label: "Webhook Verify Token", key: "waVerifyToken", type: "password", placeholder: "Enter webhook verification token (Meta only)", hint: "Required for Meta Webhook setup verification" },
      { label: "Webhook URL", key: "waWebhookUrl", type: "webhook-url", hint: "Copy → paste as Meta Callback URL. Without this, outbound works but replies never arrive." },
      { label: "Call follow-up template", key: "waCallFollowUpTemplate", placeholder: "e.g. difmo_services_intro", hint: "Approved Meta template name used mid-call when the lead hasn't messaged you in 24h. Leave empty to email instead." },
      { label: "Call follow-up template language", key: "waCallFollowUpLang", placeholder: "en", hint: "Language code for the call follow-up template (e.g. en, en_US, hi)." },
    ],
  },
  {
    key: "voice",
    title: "Voice Calls",
    description: "Outbound & inbound AI voice calls",
    Icon: IconPhone,
    iconBg: "rgba(245,166,35,0.1)",
    iconColor: "#f5a623",
    togglable: true,
    fields: [
      // ── 1. Telephony / Call Provider ──
      { label: "Call Provider", key: "callProvider", placeholder: "", options: ["Plivo", "Twilio Voice", "Vapi.ai", "Bland.ai"], hint: "Telephony provider for placing and receiving phone calls (Plivo recommended for India)" },
      { label: "Plivo Auth ID", key: "plivoAuthId", placeholder: "MAMDE2YTGYZDQTMGFMNS", hint: "Plivo Account Auth ID (from Plivo Console)" },
      { label: "Plivo Auth Token", key: "plivoAuthToken", type: "password", placeholder: "Enter Plivo Auth Token...", hint: "Plivo Account Auth Token" },
      { label: "AI phone number (Plivo)", key: "callerPhone", placeholder: "918065535939", hint: "The Plivo number the AI calls from - shown to leads as the caller ID. With incoming calls on, the AI also answers this number, and the client can forward their own number to it." },
      { label: "Call API Key (Vapi / Alternative)", key: "callApiKey", type: "password", placeholder: "Enter API key...", hint: "Used if call provider is Vapi or Bland.ai" },

      // ── 2. Voice / Conversational AI Engine ──
      { label: "Voice Provider", key: "voiceProvider", placeholder: "", options: ["Google Gemini", "ElevenLabs"], hint: "The engine that speaks on calls. Only Gemini and ElevenLabs can talk on phone calls." },
      { label: "Gemini API Key", key: "geminiApiKey", type: "password", placeholder: "Enter Gemini API key (or uses GEMINI_API_KEY from .env)...", hint: "Google AI Studio API Key for Gemini Live Voice synthesis" },
      { label: "Gemini Voice Model", key: "geminiVoiceModel", placeholder: "gemini-2.5-flash-native-audio-preview-12-2025", options: ["gemini-2.5-flash-native-audio-preview-12-2025", "gemini-2.0-flash-exp"], hint: "Gemini native audio model" },
      { label: "ElevenLabs ConvAI Agent ID", key: "elevenLabsAgentId", placeholder: "agent_6001m54cz5fbfw78qqx5a8qhb8yg", hint: "Agent ID from ElevenLabs Conversational AI dashboard" },
      { label: "Voice API Key (ElevenLabs)", key: "voiceApiKey", type: "password", placeholder: "Enter ElevenLabs API key...", hint: "Your ElevenLabs account API key" },
      { label: "Voice Name / ID", key: "voiceId", placeholder: "Select an AI voice", hint: "Gemini: a voice name like Puck. ElevenLabs: a 20-character voice ID. Anything else is ignored and calls use the ElevenLabs agent's own voice." },

      // ── 3. Speech-to-Text & Transcription ──
      { label: "Speech-to-Text Provider", key: "sttProvider", placeholder: "", options: ["Deepgram", "OpenAI Whisper"], hint: "Real-time transcription engine" },
      { label: "STT API Key (Deepgram)", key: "sttApiKey", type: "password", placeholder: "Enter Deepgram API key..." },

      // ── 4. Call Script & Behavior ──
      { label: "Call Language", key: "callLanguage", placeholder: "", options: ["Hindi", "Hinglish", "English"], hint: "Language the AI agent speaks on calls (it switches if the lead prefers another)." },
      { label: "Call Opening Greeting", key: "callGreeting", type: "textarea", placeholder: "नमस्ते! मैं प्रिया बोल रही हूँ DIFMO से। क्या मेरी बात {{company}} से हो रही है?", hint: "First words the AI agent speaks. Placeholders: {{leadName}}, {{company}}, {{businessType}}, {{location}}. Never hard-code one lead's name here. Empty = a short default greeting in the call language." },
      { label: "Call Script / AI Prompt", key: "callScript", type: "textarea", placeholder: "You are Priya, a business consultant at Acme. Understand how {{company}} gets customers today and offer a free 15-minute call...", hint: "Who the agent is and the goal of the call. Each call automatically adds the lead's business details (name, type, city, website), your Services Offered and the call language - keep this generic, not about one lead." },
      { label: "Max Call Duration (minutes)", key: "callMaxDuration", placeholder: "", options: ["2", "3", "5", "7", "10", "15"], hint: "Call ends automatically after this duration" },
      { label: "Call Window Start (hour, 24h)", key: "callWindowStart", placeholder: "9", hint: "Earliest hour (IST, or CALL_TIMEZONE) AI calls to leads may start, e.g. 9 = 9 AM. Leave both empty for no limit." },
      { label: "Call Window End (hour, 24h)", key: "callWindowEnd", placeholder: "18", hint: "Calls are refused from this hour on, e.g. 18 = 6 PM" },
      { label: "Max Simultaneous Calls", key: "callConcurrency", placeholder: "", options: ["3", "1", "2", "5", "10"], hint: "How many AI calls may run at once (Call selected, sequences and campaigns). The next lead is dialled as soon as a line frees up. Check your voice plan allows this many." },
      { label: "Record Calls", key: "callRecording", placeholder: "", options: ["On", "Off"], hint: "Saves a recording of each AI call (playable in the lead's Call tab). Tell callees the call is recorded where required." },
      { label: "Voicemail Detection", key: "callVoicemailDetection", placeholder: "", options: ["Off", "Hang up on voicemail"], hint: "Hang up automatically when an answering machine picks up" },
    ],
  },
  {
    key: "email",
    title: "Email",
    description: "Outreach emails via SMTP or API providers",
    Icon: IconMail,
    iconBg: "rgba(77,171,247,0.1)",
    iconColor: "#4dabf7",
    togglable: true,
    fields: [
      { label: "Provider", key: "emailProvider", placeholder: "", options: ["SMTP", "Resend", "SendGrid", "Mailgun"], hint: "Choose how emails are sent" },
      { label: "API Key", key: "emailApiKey", type: "password", placeholder: "API key (Resend / SendGrid / Mailgun)", hint: "Not needed for SMTP" },
      { label: "SMTP Host", key: "smtpHost", placeholder: "smtp.gmail.com", hint: "SMTP only - e.g. smtp.gmail.com, smtp.zoho.com" },
      { label: "SMTP Port", key: "smtpPort", placeholder: "587", hint: "SMTP only - 587 (TLS) · 465 (SSL)" },
      { label: "SMTP Username", key: "smtpUser", placeholder: "you@gmail.com", hint: "SMTP only - usually your email address" },
      { label: "SMTP Password", key: "smtpPass", type: "password", placeholder: "App password", hint: "Gmail: use App Password (not login password)" },
      { label: "From Name", key: "smtpFromName", placeholder: "Carpenter Agent", hint: "Display name shown to recipients" },
      { label: "From Address", key: "smtpFrom", placeholder: "you@gmail.com", hint: "Sender email address" },
      { label: "IMAP Host", key: "imapHost", placeholder: "imap.gmail.com", hint: "IMAP only - e.g. imap.gmail.com, imap.zoho.com" },
      { label: "IMAP Port", key: "imapPort", placeholder: "993", hint: "IMAP only - default 993 (SSL)" },
      { label: "IMAP Username", key: "imapUser", placeholder: "you@gmail.com", hint: "IMAP only - usually your email address" },
      { label: "IMAP Password", key: "imapPass", type: "password", placeholder: "App password", hint: "Gmail: use App Password (same as SMTP Password)" },
    ],
  },
  {
    key: "sms",
    title: "SMS",
    description: "Text message outreach & alerts",
    Icon: IconMessage,
    iconBg: "rgba(204,153,255,0.1)",
    iconColor: "#cc99ff",
    togglable: true,
    fields: [
      { label: "Provider", key: "smsProvider", placeholder: "", options: ["Twilio SMS", "MSG91", "Plivo"] },
      { label: "Account SID / Auth ID", key: "smsAccountSid", placeholder: "Twilio Account SID or Plivo Auth ID", hint: "Required for Twilio & Plivo. Leave blank for MSG91." },
      { label: "Auth Token / API Key", key: "smsApiKey", type: "password", placeholder: "Twilio Auth Token or MSG91/Plivo API key" },
      { label: "From Number / Sender ID", key: "smsFrom", placeholder: "+91xxxxxxxxxx or SENDER", hint: "Registered number or sender ID with your provider" },
      { label: "Webhook URL", key: "smsWebhookUrl", type: "webhook-url", hint: "Copy this and paste in your Provider dashboard" },
    ],
  },
  {
    key: "calendly",
    title: "Calendly",
    description: "Booking links & auto webhook sync",
    Icon: IconCalendar,
    iconBg: "rgba(0,111,243,0.1)",
    iconColor: "#006ff3",
    fields: [
      { label: "Calendly Event Link", key: "calendlyLink", placeholder: "https://calendly.com/your-name/30min", hint: "Paste your public booking page URL" },
      { label: "Personal Access Token", key: "calendlyApiToken", type: "password", placeholder: "eyJhbGci...", hint: "From calendly.com/integrations/api_webhooks" },
      { label: "Webhook Signing Secret", key: "calendlyWebhookSecret", type: "password", placeholder: "Signing secret from webhook creation", hint: "Used to verify incoming webhook payloads" },
    ],
  },
];

/** The customer's simple menu: business data only (keys and channels are set up by the platform admin). */
export const CUSTOMER_CARDS: SettingsCard[] = [
  { key: "business", title: "Your business", description: "What you sell & who you sell to", Icon: IconBuilding, iconBg: "rgba(16,185,129,0.1)", iconColor: "#10b981", fields: [] },
  { key: "leads", title: "Leads", description: "Fields, stages & groups", Icon: IconListDetails, iconBg: "rgba(14,165,233,0.1)", iconColor: "#0ea5e9", fields: [] },
  { key: "knowledge", title: "Knowledge base", description: "Docs & FAQs the AI answers from", Icon: IconBook, iconBg: "rgba(245,158,11,0.1)", iconColor: "#f59e0b", fields: [] },
  { key: "team", title: "Team", description: "People & workspaces", Icon: IconUsers, iconBg: "rgba(99,102,241,0.1)", iconColor: "#6366f1", fields: [] },
];

/** Old customer tab names still used in links → the page that now holds them. */
export const CUSTOMER_TAB_ALIASES: Record<string, string> = {
  profile: "business",
  playbook: "business",
  fields: "leads",
  groups: "leads",
  knowledge: "knowledge",
  team: "team",
  keys: "channels",
  channels: "channels",
  ai: "channels",
  voice: "channels",
  calls: "channels",
  whatsapp: "channels",
  email: "channels",
  sms: "channels",
  calendly: "channels",
  apify: "channels",
  "llm-scraper": "channels",
};
