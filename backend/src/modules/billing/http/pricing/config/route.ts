import { NextResponse } from "@/shared/http/next-response";
import { connectDB } from "@/infrastructure/db/connection";
import { getPricingConfig } from "@/modules/billing/application/pricing-config.service";

/** Public endpoint for Landing page & Plans calculator to read live admin-configured credit rates & plans. */
export async function GET() {
  await connectDB();
  const config = await getPricingConfig();
  return NextResponse.json(config, {
    headers: { "Cache-Control": "no-store" },
  });
}
