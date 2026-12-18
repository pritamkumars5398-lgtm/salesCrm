// @ts-nocheck - ported from Next App Router; tighten when this module is rewritten.
import { NextResponse } from "@/shared/http/next-response";
import { connectDB } from "@/infrastructure/db/connection";
import { findPack, FEATURE_LABEL } from "@/shared/lib/topups";
import { getPricingConfig } from "@/modules/billing/application/pricing-config.service";
import { authorizeWorkspace } from "@/shared/auth/access-next";
import { BillingError, applyFakeTopUp, createTopUpOrder, isFakePayment, readyPaymentConfig } from "@/modules/billing/application/billing.service";

/** POST { agentId, packId } - buy a top-up pack (organization owner only). Credits never expire. */
export async function POST(req: Request) {
  try {
    await connectDB();
    await readyPaymentConfig();
    const body = await req.json().catch(() => ({}));
    const access = await authorizeWorkspace(req, body.agentId, { minRole: "owner" });
    if (!access.ok) return access.response;
    if (!access.organizationId) return NextResponse.json({ error: "Log out and back in once, then try again." }, { status: 409 });
    const packId = String(body.packId ?? "");
    const pricing = await getPricingConfig();
    const dynPack = pricing.topUpPacks.find((p) => p.id === packId);
    const pack = dynPack
      ? { id: dynPack.id, field: "credits" as const, units: dynPack.units }
      : findPack(packId);
    if (!pack) return NextResponse.json({ error: "Pick a top-up pack." }, { status: 400 });
    const label = `${pack.units.toLocaleString("en-IN")} extra ${FEATURE_LABEL[pack.field].unit}`;
    const currency = typeof body.currency === "string" ? body.currency : undefined;

    if (isFakePayment()) {
      await applyFakeTopUp(access.organizationId, access.user._id, pack.id, currency);
      return NextResponse.json({ fake: true, topUpField: pack.field, topUpUnits: pack.units, message: `${label} added (Fake Payment Mode).` });
    }

    const order = await createTopUpOrder(access.organizationId, access.user._id, pack.id, currency);
    return NextResponse.json({
      ...order,
      name: "SalesOS",
      description: `Top-up - ${label}`,
      prefill: { name: access.user.name, email: access.user.email },
    });
  } catch (err) {
    if (err instanceof BillingError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("[Billing] top-up failed:", err);
    return NextResponse.json({ error: "Could not start the payment." }, { status: 500 });
  }
}
