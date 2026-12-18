import { describe, expect, it } from "vitest";
import { friendlyError, friendlyRunDetail, friendlyToastText } from "@/shared/lib/friendly-error";
import { readFileSync } from "node:fs";
import path from "node:path";

const cases: [string, string | null, boolean?][] = [
  ["ElevenLabs agent is missing or deleted (agent_2301m9dce4krfdy8m9ka45pxxf1n). Create/fix the agent in Channels → Voice, then try again.", "The AI voice isn't working", true],
  ["Not enough credits for an AI call (need 20 credits / minute). Buy credits or upgrade your plan.", "Out of credits", true],
  ["Insufficient balance", "The phone line isn't working", true],
  ["Plivo: Insufficient balance", "The phone line isn't working", true],
  ["Plan limit exceeded for WhatsApp messages.", "Plan limit reached", true],
  ["WhatsApp not configured - add API key and Session ID in Settings.", "WhatsApp isn't set up", true],
  ["WhatsApp template required. The lead hasn't replied yet (or the 24h window expired).", "Needs a WhatsApp template", false],
  ["Email not configured - add SMTP/API settings in Settings.", "Email isn't set up", true],
  ["Failed to fetch", "No connection", false],
  ["Unexpected token '<', \"<!DOCTYPE \"... is not valid JSON", "Server problem", false],
  ["Plivo refused the Auth ID / Auth Token.", "The phone line isn't working", true],
  ["Caller Phone Number (your Plivo number) is missing or invalid (Settings → Voice Calls).", "The phone line isn't working", true],
  ["No public URL for Plivo callbacks. Set PUBLIC_APP_URL (e.g. your ngrok https URL) in .env.", "Call server isn't ready", true],
  ["Lead validation failed: lastName: Path `lastName` is required.", "Something is missing", false],
  ["E11000 duplicate key error collection: leads index", "Already exists", false],
  ["This lead asked not to be called (Do not call).", "This lead asked not to be called", false],
  ["Imported 500 leads", null],
  ["Add at most 5 of your own numbers.", null],
  ["Enter a valid email address.", null],
  ["Couldn't save: ElevenLabs refused to start a session: invalid api key", "The AI voice key is wrong", true],
  ["Free users cannot use library voices via the API. Pick a premade voice (e.g. Sarah) or upgrade your ElevenLabs plan.", "That voice needs a paid ElevenLabs plan", true],
  ["Called +91 550 123 4567 - no answer", null],
];

describe("friendly errors", () => {
  it.each(cases)("%s", (raw, title, blocking) => {
    const f = friendlyError(raw, { isAdmin: false });
    expect(f.technical ? f.title : null).toBe(title);
    if (blocking !== undefined) expect(f.blocking).toBe(blocking);
  });

  it("keeps a plain prefix and translates the rest", () => {
    expect(friendlyToastText("Couldn't load voices: Failed to fetch", false).text).toBe("Couldn't load voices: No connection - Check your internet and try again.");
  });

  it("admins get a fix link, customers are told to ask the admin", () => {
    const raw = "ElevenLabs agent is missing or deleted (agent_x).";
    expect(friendlyError(raw, { isAdmin: true }).action?.href).toContain("channel=voice");
    expect(friendlyError(raw, { isAdmin: false }).action).toBeUndefined();
    expect(friendlyError(raw, { isAdmin: false }).fix).toMatch(/platform admin/);
  });

  it("run summaries keep their Stopped / Not started label", () => {
    expect(friendlyRunDetail("Not started - ElevenLabs: Invalid API key")).toMatch(/^Not started - The AI voice key is wrong/);
    expect(friendlyRunDetail("Imported 6 new leads. No one contacted (sync only).")).toBe("Imported 6 new leads. No one contacted (sync only).");
  });

  it("the web copy and this copy are the same rules", () => {
    const strip = (s: string) => s.replace(/^\/\*\* Copy of.*\n/, "");
    const web = readFileSync(path.resolve(__dirname, "../../../../frontend/src/lib/friendly-error.ts"), "utf8");
    const api = readFileSync(path.resolve(__dirname, "../../shared/lib/friendly-error.ts"), "utf8");
    expect(strip(api)).toBe(web);
  });
});
