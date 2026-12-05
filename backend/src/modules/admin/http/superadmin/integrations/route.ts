// @ts-nocheck — ported from Next App Router; tighten when this module is rewritten.
import { NextResponse } from "@/shared/http/next-response";
import { connectDB } from "@/infrastructure/db/connection";
import { authorizeSuperadmin } from "@/shared/auth/access-next";
import { checkIntegrations } from "@/modules/settings/application/integration-status.service";

/** GET — the platform's own .env keys (used by organizations on platform credentials). */
export async function GET(req: Request) {
  await connectDB();
  const auth = await authorizeSuperadmin(req);
  if (!auth.ok) return auth.response;
  return NextResponse.json({ checkedAt: new Date().toISOString(), integrations: await checkIntegrations(null) });
}
