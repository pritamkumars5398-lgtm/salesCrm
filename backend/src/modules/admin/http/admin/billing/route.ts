import { NextResponse } from "@/shared/http/next-response";
import { connectDB } from "@/infrastructure/db/connection";
import { authorizeSuperadmin } from "@/shared/auth/access-next";
import {
  getPaymentSettingsPublic,
  updatePaymentSettings,
  type PaymentMode,
} from "@/modules/billing/application/payment-config.service";

/** GET - payment mode + Razorpay key status (secrets masked). */
export async function GET(req: Request) {
  await connectDB();
  const auth = await authorizeSuperadmin(req);
  if (!auth.ok) return auth.response;
  return NextResponse.json(await getPaymentSettingsPublic());
}

/**
 * PUT { mode?, keyId?, keySecret?, webhookSecret?, clearKeySecret?, clearWebhookSecret? }
 * Empty secret fields keep the existing secret. Mode: "fake" | "real".
 */
export async function PUT(req: Request) {
  await connectDB();
  const auth = await authorizeSuperadmin(req);
  if (!auth.ok) return auth.response;

  const body = await req.json().catch(() => ({}));
  if (body.mode !== undefined && body.mode !== "fake" && body.mode !== "real") {
    return NextResponse.json({ error: "Mode must be fake or real." }, { status: 400 });
  }

  const updated = await updatePaymentSettings({
    mode: body.mode as PaymentMode | undefined,
    keyId: typeof body.keyId === "string" ? body.keyId : undefined,
    keySecret: typeof body.keySecret === "string" ? body.keySecret : undefined,
    webhookSecret: typeof body.webhookSecret === "string" ? body.webhookSecret : undefined,
    clearKeySecret: body.clearKeySecret === true,
    clearWebhookSecret: body.clearWebhookSecret === true,
  });

  // Real mode needs both keys.
  if (updated.mode === "real" && !updated.enabled) {
    return NextResponse.json({
      ...updated,
      warning: "Real mode is on but Razorpay Key ID / Secret are missing — add them below or payments stay off.",
    });
  }

  return NextResponse.json(updated);
}
