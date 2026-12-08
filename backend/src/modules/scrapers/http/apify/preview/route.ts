// @ts-nocheck - ported from Next App Router; tighten when this module is rewritten.
import { NextResponse } from "@/shared/http/next-response";
import { connectDB } from "@/infrastructure/db/connection";
import { authorizeWorkspace } from "@/shared/auth/access-next";
import { getSyncPreview, syncPreviewForCustomer } from "@/modules/scrapers/application/sync-preview.service";
import { parseSyncTarget } from "@/modules/scrapers/application/apify.service";

// ─── GET - what "Sync Sources" would do; starts nothing ──────────────────────
export async function GET(req: Request) {
  await connectDB();
  const { searchParams } = new URL(req.url);
  const access = await authorizeWorkspace(req, searchParams.get("agentId"));
  if (!access.ok) return access.response;
  const target = parseSyncTarget({ keyword: searchParams.get("keyword"), locations: searchParams.get("locations") ?? undefined, total: searchParams.get("total") });
  const preview = await getSyncPreview(access.agentId, target);
  // Customers see plain words; provider, model and actor names are for the platform admin.
  return NextResponse.json(access.user.isSuperadmin ? preview : syncPreviewForCustomer(preview));
}
