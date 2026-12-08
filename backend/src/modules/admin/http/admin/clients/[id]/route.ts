// @ts-nocheck - ported from Next App Router; tighten when this module is rewritten.
import { NextResponse } from "@/shared/http/next-response";
import { connectDB } from "@/infrastructure/db/connection";
import { authorizeSuperadmin } from "@/shared/auth/access-next";
import { getClient, updateClient, type ClientUpdate } from "@/modules/admin/application/admin.service";

/** GET - one client in full (superadmin only). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await connectDB();
  const auth = await authorizeSuperadmin(req);
  if (!auth.ok) return auth.response;
  const client = await getClient((await params).id);
  if (!client) return NextResponse.json({ error: "Client not found." }, { status: 404 });
  return NextResponse.json(client);
}

/** PATCH - change plan, expiry, limits / feature switches, platform keys, free credits (superadmin only). */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await connectDB();
  const auth = await authorizeSuperadmin(req);
  if (!auth.ok) return auth.response;
  const body = (await req.json().catch(() => ({}))) as ClientUpdate;
  try {
    const client = await updateClient((await params).id, body);
    return NextResponse.json(client);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Couldn't save." }, { status: 400 });
  }
}
