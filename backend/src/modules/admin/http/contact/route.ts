// @ts-nocheck - ported from Next App Router; tighten when this module is rewritten.
import { NextResponse } from "@/shared/http/next-response";
import { connectDB } from "@/infrastructure/db/connection";
import { ContactMessage } from "@/infrastructure/db/models/ContactMessage";
import { notifyAdminsOfContact } from "@/modules/admin/application/platform-admin-alert.service";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** POST /api/contact — public landing Contact Us form. */
export async function POST(req: Request) {
  await connectDB();
  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const name = String(body.name || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const phone = String(body.phone || "").trim();
  const company = String(body.company || "").trim();
  const subject = String(body.subject || "General").trim() || "General";
  const message = String(body.message || "").trim();

  if (name.length < 2) return NextResponse.json({ error: "Please enter your name" }, { status: 400 });
  if (!EMAIL_RE.test(email)) return NextResponse.json({ error: "Please enter a valid email" }, { status: 400 });
  if (message.length < 10) return NextResponse.json({ error: "Message is too short" }, { status: 400 });
  if (message.length > 4000) return NextResponse.json({ error: "Message is too long" }, { status: 400 });

  // Light spam guard: same email flooding
  const recent = await ContactMessage.countDocuments({
    email,
    createdAt: { $gte: new Date(Date.now() - 10 * 60 * 1000) },
  });
  if (recent >= 3) {
    return NextResponse.json({ error: "Too many messages — try again in a few minutes" }, { status: 429 });
  }

  const row = await ContactMessage.create({
    name: name.slice(0, 120),
    email: email.slice(0, 200),
    phone: phone.slice(0, 40),
    company: company.slice(0, 160),
    subject: subject.slice(0, 120),
    message: message.slice(0, 4000),
    status: "new",
    source: "landing",
  });

  // Email superadmins — never block the visitor if SMTP fails
  void notifyAdminsOfContact({
    name: row.name,
    email: row.email,
    phone: row.phone,
    company: row.company,
    subject: row.subject,
    message: row.message,
    source: row.source,
  }).catch((err) => console.error("[contact] admin alert failed", err));

  return NextResponse.json({ ok: true, id: String(row._id) });
}
