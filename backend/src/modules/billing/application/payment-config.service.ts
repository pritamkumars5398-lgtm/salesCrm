import { PlatformConfig, PAYMENT_CONFIG_KEYS } from "@/infrastructure/db/models/PlatformConfig";

export type PaymentMode = "fake" | "real";

export interface PaymentSettings {
  mode: PaymentMode;
  keyId: string;
  keySecret: string;
  webhookSecret: string;
  /** Where the active mode/keys came from after merge */
  source: "db" | "env";
}

function envSettings(): PaymentSettings {
  const modeRaw = (process.env.PAYMENT_MODE || "").toLowerCase().trim();
  const mode: PaymentMode =
    modeRaw === "fake" || modeRaw === "mock" || modeRaw === "test" ? "fake" : "real";
  return {
    mode,
    keyId: process.env.RAZORPAY_KEY_ID || "",
    keySecret: process.env.RAZORPAY_KEY_SECRET || "",
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || "",
    source: "env",
  };
}

let cache: PaymentSettings | null = null;
let loadPromise: Promise<PaymentSettings> | null = null;

function mapFromDb(rows: { key: string; value: string }[]): Partial<PaymentSettings> {
  const byKey = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  const out: Partial<PaymentSettings> = {};
  const mode = (byKey[PAYMENT_CONFIG_KEYS.mode] || "").toLowerCase().trim();
  if (mode === "fake" || mode === "real") out.mode = mode;
  if (byKey[PAYMENT_CONFIG_KEYS.keyId] !== undefined) out.keyId = byKey[PAYMENT_CONFIG_KEYS.keyId];
  if (byKey[PAYMENT_CONFIG_KEYS.keySecret] !== undefined) out.keySecret = byKey[PAYMENT_CONFIG_KEYS.keySecret];
  if (byKey[PAYMENT_CONFIG_KEYS.webhookSecret] !== undefined) out.webhookSecret = byKey[PAYMENT_CONFIG_KEYS.webhookSecret];
  return out;
}

/** Load DB overrides (if any) on top of .env defaults. */
export async function refreshPaymentSettings(): Promise<PaymentSettings> {
  const base = envSettings();
  try {
    const rows = await PlatformConfig.find({
      key: { $in: Object.values(PAYMENT_CONFIG_KEYS) },
    }).lean();
    if (!rows.length) {
      cache = base;
      return cache;
    }
    const override = mapFromDb(rows);
    const hasDbMode = override.mode !== undefined;
    const hasDbKeys = override.keyId !== undefined || override.keySecret !== undefined;
    cache = {
      mode: override.mode ?? base.mode,
      keyId: override.keyId !== undefined ? override.keyId : base.keyId,
      keySecret: override.keySecret !== undefined ? override.keySecret : base.keySecret,
      webhookSecret: override.webhookSecret !== undefined ? override.webhookSecret : base.webhookSecret,
      source: hasDbMode || hasDbKeys ? "db" : "env",
    };
  } catch (err) {
    console.warn("[PaymentConfig] DB load failed, using .env:", err instanceof Error ? err.message : err);
    cache = base;
  }
  return cache;
}

/** Ensure cache is warm (safe to call often). */
export async function ensurePaymentSettings(): Promise<PaymentSettings> {
  if (cache) return cache;
  if (!loadPromise) {
    loadPromise = refreshPaymentSettings().finally(() => { loadPromise = null; });
  }
  return loadPromise;
}

/** Sync read — uses cache if warm, otherwise .env only. */
export function getPaymentSettingsSync(): PaymentSettings {
  return cache ?? envSettings();
}

export async function getPaymentSettingsPublic() {
  const s = await ensurePaymentSettings();
  const hint = (secret: string) => (secret.length > 4 ? `••••${secret.slice(-4)}` : secret ? "••••" : "");
  const fake = s.mode === "fake";
  return {
    mode: s.mode,
    source: s.source,
    keyId: s.keyId,
    keySecretSet: !!s.keySecret,
    webhookSecretSet: !!s.webhookSecret,
    keySecretHint: hint(s.keySecret),
    webhookSecretHint: hint(s.webhookSecret),
    enabled: fake || !!(s.keyId && s.keySecret),
  };
}

export interface PaymentSettingsUpdate {
  mode?: PaymentMode;
  keyId?: string;
  /** Omit or empty = keep existing secret */
  keySecret?: string;
  webhookSecret?: string;
  clearKeySecret?: boolean;
  clearWebhookSecret?: boolean;
}

export async function updatePaymentSettings(patch: PaymentSettingsUpdate): Promise<ReturnType<typeof getPaymentSettingsPublic>> {
  const ops: { key: string; value: string }[] = [];

  if (patch.mode === "fake" || patch.mode === "real") {
    ops.push({ key: PAYMENT_CONFIG_KEYS.mode, value: patch.mode });
  }
  if (typeof patch.keyId === "string") {
    ops.push({ key: PAYMENT_CONFIG_KEYS.keyId, value: patch.keyId.trim() });
  }
  if (patch.clearKeySecret) {
    ops.push({ key: PAYMENT_CONFIG_KEYS.keySecret, value: "" });
  } else if (typeof patch.keySecret === "string" && patch.keySecret.trim()) {
    ops.push({ key: PAYMENT_CONFIG_KEYS.keySecret, value: patch.keySecret.trim() });
  }
  if (patch.clearWebhookSecret) {
    ops.push({ key: PAYMENT_CONFIG_KEYS.webhookSecret, value: "" });
  } else if (typeof patch.webhookSecret === "string" && patch.webhookSecret.trim()) {
    ops.push({ key: PAYMENT_CONFIG_KEYS.webhookSecret, value: patch.webhookSecret.trim() });
  }

  for (const { key, value } of ops) {
    await PlatformConfig.findOneAndUpdate(
      { key },
      { $set: { value } },
      { upsert: true, new: true },
    );
  }

  await refreshPaymentSettings();
  return getPaymentSettingsPublic();
}
