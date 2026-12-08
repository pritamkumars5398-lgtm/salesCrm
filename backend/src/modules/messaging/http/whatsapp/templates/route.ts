// @ts-nocheck - ported from Next App Router; tighten when this module is rewritten.
import { NextResponse } from "@/shared/http/next-response";
import { connectDB } from "@/infrastructure/db/connection";
import { authorizeWorkspace } from "@/shared/auth/access-next";
import { getWhatsAppConfig } from "@/modules/settings/application/settings.service";

interface MetaComponent {
  type: string;
  text?: string;
}

interface MetaTemplate {
  id: string;
  name: string;
  status: string;
  language: string;
  category: string;
  components?: MetaComponent[];
}

export async function GET(req: Request) {
  await connectDB();
  const { searchParams } = new URL(req.url);
  const access = await authorizeWorkspace(req, searchParams.get("agentId"));
  if (!access.ok) return access.response;

  const cfg = await getWhatsAppConfig(access.agentId);
  if (!cfg || cfg.provider !== "Meta Cloud API") {
    return NextResponse.json({ templates: [], provider: cfg?.provider ?? null });
  }

  try {
    const phoneRes = await fetch(`https://graph.facebook.com/v20.0/${encodeURIComponent(cfg.sessionId)}?fields=health_status`, {
      headers: { Authorization: `Bearer ${cfg.apiKey}` },
    });
    const phoneJson = await phoneRes.json().catch(() => ({}));
    const wabaId = phoneJson?.health_status?.entities?.find((e: { entity_type?: string }) => e.entity_type === "WABA")?.id;
    if (!wabaId) {
      return NextResponse.json({ templates: [], provider: cfg.provider, error: "Could not resolve WhatsApp Business Account ID." });
    }

    const tplRes = await fetch(
      `https://graph.facebook.com/v20.0/${encodeURIComponent(wabaId)}/message_templates?fields=name,status,language,category,components&limit=50`,
      { headers: { Authorization: `Bearer ${cfg.apiKey}` } }
    );
    const tplJson = await tplRes.json().catch(() => ({}));
    if (!tplRes.ok) {
      return NextResponse.json({ templates: [], provider: cfg.provider, error: tplJson?.error?.message || "Failed to load templates." });
    }

    const templates = ((tplJson.data ?? []) as MetaTemplate[]).map((t) => {
      const headerText = t.components?.find((c) => c.type === "HEADER")?.text ?? "";
      const bodyText = t.components?.find((c) => c.type === "BODY")?.text ?? "";
      const footerText = t.components?.find((c) => c.type === "FOOTER")?.text ?? "";
      const matches = bodyText.match(/\{\{\d+\}\}/g) ?? [];
      const paramCount = new Set(matches).size;
      return {
        id: t.id,
        name: t.name,
        status: t.status,
        language: t.language,
        category: t.category,
        headerText,
        bodyText,
        footerText,
        paramCount,
      };
    });

    return NextResponse.json({ templates, provider: cfg.provider });
  } catch (err) {
    return NextResponse.json({
      templates: [],
      provider: cfg.provider,
      error: err instanceof Error ? err.message : "Failed to load templates.",
    });
  }
}
