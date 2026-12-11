// @ts-nocheck - ported from Next App Router; tighten when this module is rewritten.
import { NextResponse } from "@/shared/http/next-response";
import { connectDB } from "@/infrastructure/db/connection";
import { BillingError, confirmPayment, markPaymentFailed, readyPaymentConfig, verifyWebhookSignature } from "@/modules/billing/application/billing.service";

/**
 * Razorpay webhook (Dashboard → Webhooks → https://<your-domain>/api/webhooks/razorpay,
 * events: payment.captured, order.paid, payment.failed; secret from Admin → Payments or .env).
 * Covers buyers who close the tab before the checkout callback runs.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  await connectDB();
  await readyPaymentConfig();
  if (!verifyWebhookSignature(raw, req.headers.get("x-razorpay-signature"))) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }
  let event: { event?: string; payload?: { payment?: { entity?: { id?: string; order_id?: string; error_description?: string } } } };
  try {
    event = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const payment = event.payload?.payment?.entity;
  if (!payment?.id || !payment.order_id) return NextResponse.json({ ok: true, ignored: true });

  try {
    if (event.event === "payment.captured" || event.event === "order.paid") {
      await confirmPayment(payment.order_id, payment.id);
    } else if (event.event === "payment.failed") {
      await markPaymentFailed(payment.order_id, payment.error_description || "Payment failed");
    }
  } catch (err) {
    // Unknown orders (not ours) are acknowledged so Razorpay stops retrying; real errors are retried.
    if (err instanceof BillingError && err.status === 404) return NextResponse.json({ ok: true, ignored: true });
    console.error("[Razorpay webhook]", err);
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
