/** Copy of frontend/src/lib/friendly-error.ts - keep the two in step. Used for owner emails. */
/**
 * Turns technical error text (from the server, a provider or the browser) into
 * something a business owner understands: what went wrong, and what to do.
 *
 * - `blocking` errors are setup problems that will keep failing until someone
 *   fixes them (AI voice, phone line, WhatsApp/email setup, credits): those are
 *   shown as a pop-up alert, everything else as a toast.
 * - Customers can't change keys/providers (the platform admin sets those up),
 *   so their "what to do" says to ask the admin; the admin gets a link instead.
 * - Text that is already plain (no match) is passed through, trimmed.
 */

export interface FriendlyError {
  title: string;
  message: string;
  fix?: string;
  /** `{agent}` in href is replaced with the open workspace id. */
  action?: { label: string; href: string };
  blocking: boolean;
  /** The original text, for "Technical details". Empty when nothing was translated. */
  technical: string;
}

type Rule = {
  test: RegExp;
  build: (raw: string, admin: boolean) => Omit<FriendlyError, "technical">;
};

const ASK_ADMIN = "Something went wrong — please contact your platform admin for this.";
const VOICE = "/settings/{agent}?tab=channels&channel=voice";
const WHATSAPP = "/settings/{agent}?tab=channels&channel=whatsapp";
const EMAIL = "/settings/{agent}?tab=channels&channel=email";
const go = (admin: boolean, label: string, href: string) => (admin ? { label, href } : undefined);

const RULES: Rule[] = [
  // ── Session / network / server ─────────────────────────────────────────────
  {
    test: /failed to fetch|networkerror|network request failed|load failed|err_internet|err_network|econnrefused|socket hang up/i,
    build: () => ({ title: "No connection", message: "We couldn't reach the server.", fix: "Check your internet and try again.", blocking: false }),
  },
  {
    test: /(status|code|http)\W{0,3}401\b|\(401\)|^401\b|unauthori[sz]ed|jwt expired|session expired|not logged in|invalid token/i,
    build: () => ({ title: "Please sign in again", message: "Your session has ended.", fix: "Sign in again, then repeat what you were doing.", blocking: false }),
  },
  {
    test: /(status|code|http)\W{0,3}403\b|\(403\)|^403\b|forbidden|not allowed to|permission denied|only the (owner|admin|platform admin)/i,
    build: (raw) => ({ title: "Not allowed", message: /only the/i.test(raw) ? raw : "Your role can't do this.", fix: "Ask the workspace owner if you need access.", blocking: false }),
  },
  {
    test: /(status|code|http)\W{0,3}429\b|\(429\)|too many requests|rate.?limit/i,
    build: () => ({ title: "Too many tries", message: "Too many requests in a short time.", fix: "Wait a minute and try again.", blocking: false }),
  },
  {
    test: /timed? ?out|timeout|aborterror|the operation was aborted/i,
    build: () => ({ title: "That took too long", message: "The service didn't answer in time.", fix: "Try again in a moment.", blocking: false }),
  },
  {
    test: /unexpected token .* json|is not valid json|<!doctype|bad gateway|(status|code|http)\W{0,3}50[234]\b|\(50[234]\)|service unavailable|gateway time/i,
    build: () => ({ title: "Server problem", message: "The server is restarting or had a problem.", fix: "Wait a minute and try again. If it keeps happening, tell support.", blocking: false }),
  },
  {
    test: /internal server error|(status|code|http)\W{0,3}500\b|\(500\)|cannot read propert|undefined is not|is not a function|typeerror|referenceerror/i,
    build: () => ({ title: "Something went wrong", message: "Something broke on our side.", fix: "Try again. If it keeps happening, tell support what you were doing.", blocking: false }),
  },
  {
    test: /e11000|duplicate key/i,
    build: () => ({ title: "Already exists", message: "Something with the same details is already saved.", fix: "Change the name / phone / email, or open the existing one.", blocking: false }),
  },
  {
    test: /path `(\w+)` is required|validation failed/i,
    build: (raw) => {
      const field = raw.match(/path `(\w+)` is required/i)?.[1];
      const words = field ? field.replace(/([A-Z])/g, " $1").toLowerCase() : "";
      return { title: "Something is missing", message: field ? `Please fill in the ${words}.` : "Some required details are missing.", blocking: false };
    },
  },
  {
    test: /cast to objectid failed|invalid id|valid agentid is required/i,
    build: () => ({ title: "Couldn't find that", message: "It may have been deleted, or the page is out of date.", fix: "Refresh the page and try again.", blocking: false }),
  },

  // ── Money / limits / hours ─────────────────────────────────────────────────
  {
    test: /not enough credits|out of (call )?credits|credits (are )?(used up|exhausted|empty)|insufficient credits/i,
    build: () => ({ title: "Out of credits", message: "Your credits are fully used.", fix: "Top up credits or upgrade your plan to use this service again.", action: { label: "See plans", href: "/plans/{agent}" }, blocking: true }),
  },
  {
    test: /plan limit exceeded|monthly .* limit|limit reached|limit exceeded/i,
    build: (raw) => {
      const what = raw.match(/for ([A-Za-z ]+?)\.?$/i)?.[1]?.toLowerCase();
      return { title: "Plan limit reached", message: `You've used this month's ${what || "allowance"} on your plan.`, fix: "Upgrade your plan, or wait until next month.", action: { label: "See plans", href: "/plans/{agent}" }, blocking: true };
    },
  },
  {
    test: /outside (business|calling) hours|calling hours/i,
    build: (raw) => ({ title: "Outside calling hours", message: raw.match(/calls? (go|are allowed)[^.]*\./i)?.[0] ?? "Calls only go out during your calling hours.", fix: "It will continue in calling hours, or change the hours in Settings.", blocking: false }),
  },
  {
    test: /do not call|asked not to be called/i,
    build: () => ({ title: "This lead asked not to be called", message: "They said they're not interested, so we don't call them.", blocking: false }),
  },
  {
    test: /recontact|cooldown|contacted .* (24|in the last)/i,
    build: () => ({ title: "Contacted recently", message: "This lead was contacted in the last 24 hours.", fix: "Try again tomorrow so it doesn't feel like spam.", blocking: false }),
  },

  // ── AI voice ───────────────────────────────────────────────────────────────
  {
    test: /elevenlabs.*(missing|deleted|not found)|agent is missing|no elevenlabs agent|elevenagentid is required/i,
    build: (_r, admin) => ({ title: "The AI voice isn't working", message: admin ? "The AI voice agent was deleted or can't be found, so the AI can't talk on calls." : "This voice service is not available right now.", fix: admin ? "Create or pick the agent again in Channels → Voice." : ASK_ADMIN, action: go(admin, "Open voice settings", VOICE), blocking: true }),
  },
  {
    test: /free users cannot use library voices|library voice|upgrade your subscription to use this voice|paid plan.*voice/i,
    build: (_r, admin) => ({ title: "That voice needs a paid ElevenLabs plan", message: admin ? "The chosen voice is a library voice. Free ElevenLabs accounts can only use the built-in (premade) voices." : "This voice is not available right now.", fix: admin ? "In Channels → Voice, pick a premade voice like Sarah, or upgrade the ElevenLabs plan." : ASK_ADMIN, action: go(admin, "Open voice settings", VOICE), blocking: true }),
  },
  {
    test: /elevenlabs.*(quota|credits|character|exceed)|quota_exceeded|monthly quota is used up/i,
    build: (_r, admin) => ({ title: admin ? "AI voice is out of credit" : "Voice service unavailable", message: admin ? "The AI voice service has used up its credit." : "This service is not available right now.", fix: admin ? "Top up ElevenLabs or paste a new key in Channels → Voice." : ASK_ADMIN, action: go(admin, "Open voice settings", VOICE), blocking: true }),
  },
  {
    test: /invalid api key|xi-api-key|unauthorized.*eleven|elevenlabs.*401/i,
    build: (_r, admin) => ({ title: "The AI voice key is wrong", message: admin ? "ElevenLabs rejected the API key." : "This voice service is not available right now.", fix: admin ? "Paste a valid ElevenLabs API key in Channels → Voice." : ASK_ADMIN, action: go(admin, "Open voice settings", VOICE), blocking: true }),
  },
  {
    test: /elevenlabs|session failed|override for field|convai|voice api key|voice engine/i,
    build: (_r, admin) => ({ title: "The AI voice isn't working", message: admin ? "The AI voice service (ElevenLabs) refused to start." : "This voice service is not available right now.", fix: admin ? "Check the ElevenLabs key and agent in Channels → Voice." : ASK_ADMIN, action: go(admin, "Open voice settings", VOICE), blocking: true }),
  },
  {
    test: /gemini/i,
    build: (_r, admin) => ({ title: "The AI isn't set up", message: admin ? "The Google Gemini key is missing or was refused." : "This AI service is not available right now.", fix: admin ? "Add a working Gemini key in Settings." : ASK_ADMIN, blocking: true }),
  },
  {
    test: /openai|anthropic|ai key is not configured|llm|groq/i,
    build: (_r, admin) => ({ title: "The AI brain isn't set up", message: admin ? "The AI service key is missing, wrong or out of credit." : "This AI service is not available right now.", fix: admin ? "Check the AI key in Settings → AI Brain." : ASK_ADMIN, blocking: true }),
  },
  {
    test: /bridge|public_app_url|ngrok|unable to connect|did not respond|telephony/i,
    build: () => ({ title: "Call server isn't ready", message: "The call service is temporarily unavailable.", fix: ASK_ADMIN, blocking: true }),
  },

  // ── Phone line ─────────────────────────────────────────────────────────────
  {
    test: /plivo.*(auth|refused|credential)|plivo credentials|auth id/i,
    build: (_r, admin) => ({ title: "The phone line isn't working", message: admin ? "The phone service (Plivo) refused the login." : "The calling service is not available right now.", fix: admin ? "Check the Plivo Auth ID and Token in Channels → Voice." : ASK_ADMIN, action: go(admin, "Open voice settings", VOICE), blocking: true }),
  },
  {
    test: /caller phone|isn't a number on this plivo|can't take voice calls|plivo.*(balance|cash)|insufficient (balance|funds)/i,
    build: (raw, admin) => ({ title: "The phone line isn't working", message: admin ? (/balance|cash|funds/i.test(raw) ? "The phone account (Plivo) has no balance left." : "The AI phone number is missing or not usable.") : "The calling service is not available right now.", fix: admin ? "Fix the number or top up Plivo in Channels → Voice." : ASK_ADMIN, action: go(admin, "Open voice settings", VOICE), blocking: true }),
  },
  {
    test: /plivo|call api key|vapi/i,
    build: (_r, admin) => ({ title: "Call couldn't be placed", message: "The phone service didn't accept the call.", fix: admin ? "Check the phone line in Channels → Voice, then try again." : "Try again in a few minutes. If it keeps failing, ask your platform admin.", blocking: false }),
  },
  {
    test: /invalid (phone|number)|not a valid (phone|number)|no phone number|lead has no (email or )?phone/i,
    build: () => ({ title: "No usable phone number", message: "This lead's phone number is missing or wrong.", fix: "Fix the number on the lead, then try again.", blocking: false }),
  },

  // ── WhatsApp ───────────────────────────────────────────────────────────────
  {
    test: /template required|24h window|24-hour|re-?engagement|outside the .*window|131047/i,
    build: () => ({ title: "Needs a WhatsApp template", message: "WhatsApp only allows free text within 24 hours of the lead's last reply.", fix: "Send an approved template message instead.", blocking: false }),
  },
  {
    test: /whatsapp.*(not configured|missing|not set up|isn't set up)|session id|phone number id|business account id/i,
    build: (_r, admin) => ({ title: "WhatsApp isn't set up", message: "WhatsApp isn't connected for this workspace.", fix: admin ? "Connect it in Channels → WhatsApp." : ASK_ADMIN, action: go(admin, "Open WhatsApp settings", WHATSAPP), blocking: true }),
  },
  {
    test: /(access )?token (has )?expired|error validating access token|oauthexception|code\W{0,3}190\b/i,
    build: (_r, admin) => ({ title: "WhatsApp login expired", message: "The WhatsApp access token has expired.", fix: admin ? "Paste a new token in Channels → WhatsApp." : ASK_ADMIN, action: go(admin, "Open WhatsApp settings", WHATSAPP), blocking: true }),
  },
  {
    test: /not a (valid )?whatsapp (user|number)|131026|recipient.*(not|isn't).*whatsapp/i,
    build: () => ({ title: "Not on WhatsApp", message: "This number doesn't use WhatsApp.", fix: "Try a call or email instead.", blocking: false }),
  },
  {
    test: /whatsapp/i,
    build: () => ({ title: "WhatsApp message not sent", message: "WhatsApp didn't accept the message.", fix: "Try again. If it keeps failing, check the number or use a template.", blocking: false }),
  },

  // ── Email ──────────────────────────────────────────────────────────────────
  {
    test: /email (isn't|is not|not) (set up|configured)|smtp.*(not configured|missing)|add smtp/i,
    build: (_r, admin) => ({ title: "Email isn't set up", message: "No email account is connected for this workspace.", fix: admin ? "Connect email in Channels → Email." : ASK_ADMIN, action: go(admin, "Open email settings", EMAIL), blocking: true }),
  },
  {
    test: /invalid login|\b535[ -]5\.\d|authentication failed|username and password not accepted|eauth/i,
    build: (_r, admin) => ({ title: "Email login failed", message: "The email account refused the password.", fix: admin ? "Update the email password / app password in Channels → Email." : ASK_ADMIN, action: go(admin, "Open email settings", EMAIL), blocking: true }),
  },
  {
    test: /lead has no email|no email address/i,
    build: () => ({ title: "No email address", message: "This lead has no email address.", fix: "Add one to the lead, or use WhatsApp or a call.", blocking: false }),
  },
  {
    test: /mailbox (unavailable|not found)|user unknown|\b550[ -]5\.\d|bounced|address does not exist/i,
    build: () => ({ title: "Email bounced", message: "That email address doesn't exist or can't receive mail.", fix: "Check the address on the lead.", blocking: false }),
  },

  // ── Lead sources ───────────────────────────────────────────────────────────
  {
    test: /apify|\bactor\b/i,
    build: (_r, admin) => ({ title: "Lead search isn't working", message: admin ? "The lead search service refused the request or is out of credit." : "This service is not available right now.", fix: admin ? "Check the Apify token and credit in Admin → Lead sources." : ASK_ADMIN, blocking: true }),
  },
];

/** Strip noise like "Error:", JSON wrappers and stack lines. */
function clean(raw: unknown): string {
  let s = raw instanceof Error ? raw.message : typeof raw === "string" ? raw : raw == null ? "" : String((raw as { error?: unknown }).error ?? raw);
  s = s.replace(/^(uncaught )?(error|typeerror|fetcherror):\s*/i, "").split("\n")[0].trim();
  return s.length > 300 ? `${s.slice(0, 297)}…` : s;
}

export function friendlyError(raw: unknown, opts: { isAdmin?: boolean; fallback?: string } = {}): FriendlyError {
  const text = clean(raw);
  if (!text) return { title: opts.fallback || "Something went wrong", message: "Please try again.", blocking: false, technical: "" };
  for (const rule of RULES) {
    if (rule.test.test(text)) {
      const out = rule.build(text, !!opts.isAdmin);
      return { ...out, technical: text };
    }
  }
  // Already readable: keep it.
  return { title: text, message: "", blocking: false, technical: "" };
}

/** One line for a toast or a small label. */
export function friendlyErrorLine(raw: unknown, opts: { isAdmin?: boolean } = {}): string {
  const f = friendlyError(raw, opts);
  if (!f.message) return f.title;
  return [f.title, f.fix || f.message].filter(Boolean).join(" - ");
}

/**
 * Messages often come as "Couldn't save: <technical>". Translate the part
 * after the colon and keep the plain prefix.
 */
export function friendlyToastText(message: string, isAdmin: boolean): { text: string; error: FriendlyError } {
  const full = friendlyError(message, { isAdmin });
  if (!full.technical) return { text: message, error: full };
  const prefix = message.match(/^([^:]{3,40}):\s+/)?.[1];
  const plainPrefix = prefix && !/error|exception|plivo|elevenlabs|gemini|whatsapp|smtp/i.test(prefix) ? `${prefix}: ` : "";
  return { text: `${plainPrefix}${friendlyErrorLine(message, { isAdmin })}`, error: full };
}

/** Schedule / campaign summaries like "Stopped: <reason>" or "Not started - <reason>". */
export function friendlyRunDetail(detail: string | null | undefined, opts: { isAdmin?: boolean } = {}): string {
  if (!detail) return "";
  const m = detail.match(/^((?:Not started|Stopped|Waiting|Run failed|Failed)\s*[-:]\s*)(.+)$/i);
  if (!m) return detail;
  const f = friendlyError(m[2], opts);
  if (!f.technical) return detail;
  return `${m[1]}${f.title}. ${f.fix || f.message}`.trim();
}
