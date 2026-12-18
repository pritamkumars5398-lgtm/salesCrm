import { NextResponse } from "@/shared/http/next-response";
import { connectDB } from "@/infrastructure/db/connection";
import { authorizeSuperadmin } from "@/shared/auth/access-next";
import { getPricingConfig, savePricingConfig } from "@/modules/billing/application/pricing-config.service";

export async function GET(req: Request) {
  await connectDB();
  const access = await authorizeSuperadmin(req);
  if (!access.ok) return access.response;
  const config = await getPricingConfig();
  return NextResponse.json(config);
}

export async function PUT(req: Request) {
  await connectDB();
  const access = await authorizeSuperadmin(req);
  if (!access.ok) return access.response;
  const body = await req.json().catch(() => ({}));
  const config = await savePricingConfig(body);
  return NextResponse.json(config);
}
