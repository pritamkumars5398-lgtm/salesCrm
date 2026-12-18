// @ts-nocheck - ported from Next App Router; tighten when this module is rewritten.
import { NextResponse } from "@/shared/http/next-response";
import { connectDB } from "@/infrastructure/db/connection";
import { Payment } from "@/infrastructure/db/models/Payment";
import { authorizeWorkspace } from "@/shared/auth/access-next";
import { getOrganizationLimits } from "@/modules/workspaces/application/workspace.service";
import { daysLeft, fromSubunits, readyPaymentConfig, PLAN_PERIOD_DAYS } from "@/modules/billing/application/billing.service";

/** GET ?agentId - the organization's plan period, days left and payment history. */
export async function GET(req: Request) {
  await connectDB();
  const access = await authorizeWorkspace(req, new URL(req.url).searchParams.get("agentId"));
  if (!access.ok) return access.response;
  const { enabled, mode } = await readyPaymentConfig();
  if (!access.organizationId) {
    return NextResponse.json({ enabled: false, mode, canPay: false, plan: null, payments: [] });
  }
  const [plan, payments] = await Promise.all([
    getOrganizationLimits(access.organizationId),
    Payment.find({ organizationId: access.organizationId, status: { $ne: "created" } }).sort({ createdAt: -1 }).limit(24).lean(),
  ]);
  return NextResponse.json({
    enabled,
    mode,
    canPay: access.role === "owner" || access.role === null,
    periodDays: PLAN_PERIOD_DAYS,
    plan: {
      current: plan.planId,
      purchased: plan.purchasedPlan,
      expiresAt: plan.expiresAt,
      expired: plan.expired,
      daysLeft: plan.expired ? 0 : daysLeft(plan.expiresAt),
    },
    payments: payments.map((p) => {
      const currency = p.currency ?? "INR";
      return {
        _id: String(p._id),
        kind: p.kind ?? "plan",
        planId: p.planId,
        topUpField: p.topUpField,
        topUpUnits: p.topUpUnits,
        amount: fromSubunits(p.amount, currency),
        currency,
        status: p.status,
        periodStart: p.periodStart,
        periodEnd: p.periodEnd,
        creditedDays: p.creditedDays ?? 0,
        failureReason: p.failureReason,
        createdAt: p.createdAt,
      };
    }),
  });
}
