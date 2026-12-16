"use client";
import Link from "next/link";
import SalesOsLogo from "@/components/ui/SalesOsLogo";
import SiteFooter from "@/components/landing/SiteFooter";
import { darkCss } from "@/lib/dark-css";

const BRAND = "#1f7a3a";
const INK = "#122016";

export default function LegalPage({
  title,
  updated,
  children,
}: {
  title: string;
  updated: string;
  children: React.ReactNode;
}) {
  return (
    <div className="legal-page" style={{ minHeight: "100vh", background: "var(--lg-bg)", color: "var(--lg-ink)" }}>
      <header
        style={{
          padding: "18px 24px",
          borderBottom: "1px solid var(--lg-border)",
          background: "var(--lg-card)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
        }}
      >
        <Link href="/" style={{ textDecoration: "none" }}>
          <span className="legal-logo-light"><SalesOsLogo height={26} /></span>
          <span className="legal-logo-dark"><SalesOsLogo onDark height={26} /></span>
        </Link>
        <Link href="/" style={{ fontSize: 13, fontWeight: 600, color: "var(--lg-brand)", textDecoration: "none" }}>
          ← Back to home
        </Link>
      </header>

      <main style={{ maxWidth: 720, margin: "0 auto", padding: "48px 24px 80px" }}>
        <p style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: "var(--lg-brand)", margin: "0 0 10px" }}>
          Legal
        </p>
        <h1 style={{ fontFamily: "var(--font-display)", fontSize: "clamp(28px, 4vw, 40px)", fontWeight: 800, letterSpacing: "-0.03em", margin: "0 0 8px" }}>
          {title}
        </h1>
        <p style={{ fontSize: 13, color: "var(--lg-muted)", margin: "0 0 32px" }}>Last updated {updated}</p>
        <div
          style={{
            background: "var(--lg-card)",
            borderRadius: 20,
            border: "1px solid var(--lg-border)",
            padding: "28px 28px 32px",
            fontSize: 14.5,
            lineHeight: 1.7,
            color: "var(--lg-body)",
          }}
          className="legal-body"
        >
          {children}
        </div>
      </main>

      <SiteFooter />

      <style>{`
        .legal-body h2 {
          font-family: var(--font-display);
          font-size: 17px;
          font-weight: 700;
          color: var(--lg-ink);
          margin: 28px 0 8px;
          letter-spacing: -0.02em;
        }
        .legal-body h2:first-child { margin-top: 0; }
        .legal-body p { margin: 0 0 12px; }
        .legal-body ul { margin: 0 0 12px; padding-left: 1.2em; }
        .legal-body li { margin-bottom: 6px; }
        .legal-body a { color: var(--lg-brand); font-weight: 600; }
        .legal-page {
          --lg-bg: #f4f7f2; --lg-card: #fff; --lg-ink: ${INK}; --lg-body: #374151;
          --lg-muted: #6b7280; --lg-border: rgba(18,32,22,0.08); --lg-brand: ${BRAND};
        }
        .legal-logo-dark { display: none; }
        ${darkCss(".legal-page", `
          --lg-bg: #0b120e; --lg-card: #121a14; --lg-ink: #f2f7f3; --lg-body: #c9d6cd;
          --lg-muted: #8fa395; --lg-border: rgba(255,255,255,0.08); --lg-brand: #4cc46a;
        `)}
        ${darkCss(".legal-logo-light", "display: none;")}
        ${darkCss(".legal-logo-dark", "display: inline;")}
      `}</style>
    </div>
  );
}
