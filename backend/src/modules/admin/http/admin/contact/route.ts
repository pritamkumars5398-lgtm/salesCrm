// @ts-nocheck - ported from Next App Router; tighten when this module is rewritten.
import { NextResponse } from "@/shared/http/next-response";
import { connectDB } from "@/infrastructure/db/connection";
import { authorizeSuperadmin } from "@/shared/auth/access-next";
import { ContactMessage } from "@/infrastructure/db/models/ContactMessage";
import mongoose from "mongoose";

/** GET /api/admin/contact — list Contact Us submissions. */
export async function GET(req: Request) {
  await connectDB();
  const auth = await authorizeSuperadmin(req);
  if (!auth.ok) return auth.response;

  const url = new URL(req.url);
  const status = url.searchParams.get("status") || "all";
  const filter =
    status === "new" || status === "read" || status === "done" ? { status } : {};

  const rows = await ContactMessage.find(filter).sort({ createdAt: -1 }).limit(200).lean();
  const unread = await ContactMessage.countDocuments({ status: "new" });

  return NextResponse.json({
    unread,
    messages: rows.map((r) => ({
      id: String(r._id),
      name: r.name,
      email: r.email,
      phone: r.phone || "",
      company: r.company || "",
      subject: r.subject || "General",
      message: r.message,
      status: r.status,
      source: r.source || "landing",
      createdAt: r.createdAt,
    })),
  });
}

/** PATCH /api/admin/contact — { id, status } mark read/done. */
export async function PATCH(req: Request) {
  await connectDB();
  const auth = await authorizeSuperadmin(req);
  if (!auth.ok) return auth.response;

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const id = String(body.id || "");
  const status = String(body.status || "");
  if (!mongoose.isValidObjectId(id)) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  }
  if (!["new", "read", "done"].includes(status)) {
    return NextResponse.json({ error: "Invalid status" }, { status: 400 });
  }

  const row = await ContactMessage.findByIdAndUpdate(id, { $set: { status } }, { new: true }).lean();
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });

  return NextResponse.json({
    id: String(row._id),
    status: row.status,
  });
}
