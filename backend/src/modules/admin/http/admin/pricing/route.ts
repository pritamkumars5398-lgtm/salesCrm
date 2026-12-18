import { NextResponse } from "@/shared/http/next-response";
import { connectDB } from "@/infrastructure/db/connection";
import { authorizeSuperadmin } from "@/shared/auth/access-next";
import { getPricingConfig, savePricingConfig } from "@/modules/billing/application/pricing-config.service";
import { getFxRates, refreshFxRates, SUPPORTED_CURRENCIES } from "@/modules/billing/application/fx.service";

export async function GET(req: Request) {
  await connectDB();
  const access = await authorizeSuperadmin(req);
  if (!access.ok) return access.response;
  const [config, fx] = await Promise.all([getPricingConfig(), getFxRates()]);
  return NextResponse.json({ ...config, fx, supportedCurrencies: SUPPORTED_CURRENCIES });
}

export async function PUT(req: Request) {
  await connectDB();
  const access = await authorizeSuperadmin(req);
  if (!access.ok) return access.response;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body (ensure Content-Type: application/json)" },
      { status: 400 },
    );
  }
  if (!body || typeof body !== "object" || Object.keys(body as Record<string, unknown>).length === 0) {
    return NextResponse.json({ error: "Empty pricing payload" }, { status: 400 });
  }
  const [config, fx] = await Promise.all([savePricingConfig(body), getFxRates()]);
  return NextResponse.json({ ...config, fx, supportedCurrencies: SUPPORTED_CURRENCIES });
}

export async function POST(req: Request) {
  await connectDB();
  const access = await authorizeSuperadmin(req);
  if (!access.ok) return access.response;
  const body = await req.json().catch(() => ({}));
  if (body?.action === "refreshFx") {
    const [config, fx] = await Promise.all([getPricingConfig(), refreshFxRates()]);
    return NextResponse.json({ ...config, fx, supportedCurrencies: SUPPORTED_CURRENCIES });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
