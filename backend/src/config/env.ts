/**
 * The one place that reads process.env for the server's core settings. Values are
 * checked once at startup, so a missing secret stops the boot instead of failing
 * on the first request.
 *
 * Integration keys (Plivo, SMTP, Gemini…) are still read where they are used,
 * inside the services; move them here as each service becomes a module.
 */
import path from "path";
import dotenv from "dotenv";
import { z } from "zod";

// backend/.env first, then repo-root .env, then frontend/.env (shared secrets).
dotenv.config({ path: path.resolve(__dirname, "../../.env"), quiet: true });
dotenv.config({ path: path.resolve(__dirname, "../../../.env"), quiet: true });
dotenv.config({ path: path.resolve(__dirname, "../../../frontend/.env"), quiet: true });

const DEV_FALLBACK_SECRET = "dev-only-insecure-session-secret-change-me";

const schema = z
  .object({
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
    PORT: z.coerce.number().int().positive().default(4000),
    HOST: z.string().default("0.0.0.0"),
    MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
    AUTH_SECRET: z.string().optional(),
    SUPERADMIN_EMAILS: z.string().default("admin@salesagent.ai"),
    WEB_ORIGIN: z.string().optional(),
  })
  .transform((v, ctx) => {
    let secret = v.AUTH_SECRET;
    if (!secret || secret.length < 32) {
      if (v.NODE_ENV === "production") {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "AUTH_SECRET must be set (32+ characters) in production." });
        return z.NEVER;
      }
      // Same fallback as the web app, so dev cookies work across both.
      secret = DEV_FALLBACK_SECRET;
    }
    return {
      ...v,
      AUTH_SECRET: secret,
      superadminEmails: v.SUPERADMIN_EMAILS.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean),
    };
  });

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const problems = parsed.error.issues.map((i) => `  - ${i.path.join(".") || "env"}: ${i.message}`).join("\n");
  console.error(`Invalid environment configuration:\n${problems}`);
  process.exit(1);
}

export const env = parsed.data;
export type Env = typeof env;

/** Vitest swaps in the memory-server URI after boot. */
export function setMongoUriForTests(uri: string) {
  (env as { MONGODB_URI: string }).MONGODB_URI = uri;
}
