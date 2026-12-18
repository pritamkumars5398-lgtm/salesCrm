import { NextResponse } from "@/shared/http/next-response";
import { connectDB } from "@/infrastructure/db/connection";
import { getPricingConfig, resolveLocalizedPricing } from "@/modules/billing/application/pricing-config.service";
import { getFxRates } from "@/modules/billing/application/fx.service";
import { resolveRequestCurrency } from "@/modules/billing/application/geo.service";

/** Public endpoint for Landing page & Plans calculator to read live admin-configured credit rates, plans & FX. */
export async function GET(req: Request) {
  await connectDB();
  const { searchParams } = new URL(req.url);
  const queryCurrency = searchParams.get("currency");
  const geo = resolveRequestCurrency(req, queryCurrency);

  const [config, fx] = await Promise.all([getPricingConfig(), getFxRates()]);
  const resolved = resolveLocalizedPricing(config, fx.rates, geo.currency);

  return NextResponse.json(
    { ...config, fx, resolved, geo },
    { headers: { "Cache-Control": "no-store" } },
  );
}
