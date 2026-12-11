// @ts-nocheck - ported from Next App Router; tighten when this module is rewritten.
import { NextResponse } from "@/shared/http/next-response";
import { connectDB } from "@/infrastructure/db/connection";
import { authorizeWorkspace } from "@/shared/auth/access-next";
import { hitRateLimit } from "@/shared/auth/rate-limit-web";
import { sendTestInterestAlert } from "@/modules/messaging/application/owner-alert.service";

/**
 * POST { agentId } — send a sample "lead is interested" email to the alert
 * address (or the owner's login email) so the customer can verify delivery.
 */
export async function POST(req: Request) {
  await connectDB();
  const body = await req.json().catch(() => ({})) as { agentId?: string };
  const access = await authorizeWorkspace(req, body.agentId);
  if (!access.ok) return access.response;
  const { agentId, user } = access;

  const wait = hitRateLimit(`interest-alert-test:${user._id}`);
  if (wait) {
    return NextResponse.json(
      { error: `Too many tests — try again in ${Math.ceil(wait / 60)} min.` },
      { status: 429 }
    );
  }

  try {
    const result = await sendTestInterestAlert(agentId);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    return NextResponse.json({
      ok: true,
      message: `Test interest alert sent to ${result.to.join(", ")}.`,
      to: result.to,
    });
  } catch (err) {
    console.error("[alerts/test] interest:", err);
    const msg = err instanceof Error ? err.message : "";
    return NextResponse.json(
      {
        error:
          user.isSuperadmin && msg
            ? msg
            : "The test email couldn't be sent. Check that email is connected for this workspace.",
      },
      { status: 502 }
    );
  }
}
