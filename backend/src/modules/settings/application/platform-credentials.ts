import { Agent } from "@/infrastructure/db/models/Agent";
import { Organization } from "@/infrastructure/db/models/Organization";

const CACHE_MS = 60_000;

declare global {
  var _platformCredCache: Map<string, { allowed: boolean; at: number }> | undefined;
}
const cache = global._platformCredCache ?? new Map<string, { allowed: boolean; at: number }>();
global._platformCredCache = cache;

/** Whether this workspace may use the platform's .env credentials as defaults. */
export async function canUsePlatformCredentials(agentId: string): Promise<boolean> {
  if (process.env.ALLOW_ENV_CREDENTIALS_FOR_ALL === "true") return true;
  const hit = cache.get(agentId);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.allowed;

  let allowed = false;
  const agent = await Agent.findById(agentId).select("organizationId").lean();
  if (agent && !agent.organizationId) {
    allowed = true; // not migrated yet - behaves exactly as before
  } else if (agent?.organizationId) {
    const org = await Organization.findById(agent.organizationId).select("usesPlatformCredentials").lean();
    allowed = !!org?.usesPlatformCredentials;
  }
  cache.set(agentId, { allowed, at: Date.now() });
  return allowed;
}

/**
 * `env("SMTP_PASS")` returns the platform value only for workspaces allowed to
 * use it, otherwise "". Use for every credential/identity fallback.
 */
export async function platformEnv(agentId: string): Promise<(name: string) => string> {
  const allowed = await canUsePlatformCredentials(agentId);
  return (name: string) => (allowed ? process.env[name] || "" : "");
}

export function clearPlatformCredentialCache() {
  cache.clear();
}

/**
 * A provider's keys must all come from ONE place. If the workspace saved any
 * part (key OR agent), the platform's .env is never used to fill the rest -
 * mixing them is how a workspace's agent ends up called with the platform's
 * key ("agent missing or deleted"). The platform pair is used only when the
 * workspace has nothing for that provider AND the account may use platform keys.
 */
export function pickPair<K extends string>(
  own: Record<K, string | undefined>,
  envNames: Record<K, string>,
  env: (name: string) => string,
): Record<K, string> & { source: "workspace" | "platform" | "none" } {
  const keys = Object.keys(envNames) as K[];
  const hasOwn = keys.some((k) => (own[k] || "").trim());
  const out = {} as Record<K, string>;
  if (hasOwn) {
    for (const k of keys) out[k] = (own[k] || "").trim();
    return { ...out, source: "workspace" };
  }
  for (const k of keys) out[k] = env(envNames[k]).trim();
  return { ...out, source: keys.some((k) => out[k]) ? "platform" : "none" };
}
