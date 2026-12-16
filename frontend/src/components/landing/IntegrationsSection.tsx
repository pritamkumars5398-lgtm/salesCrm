"use client";
import { useState, type CSSProperties, type PointerEvent } from "react";
import { IconArrowRight } from "@tabler/icons-react";
import { INTEGRATION_LOGOS } from "@/components/landing/IntegrationLogos";
import { themeVars } from "@/components/landing/themeVars";

type Category = "Lead sources" | "Ads & social" | "CRM" | "More";

type Integration = {
  name: keyof typeof INTEGRATION_LOGOS;
  category: Category;
  /** Brand colour for the hover glow and border tint (taken from the logo). */
  brand: string;
  line: string;
};

/** None of these is live yet: the section says "Rolling out next" once instead of a pill on every card. */
const INTEGRATIONS: Integration[] = [
  { name: "Apollo", category: "Lead sources", brand: "#7C3AED", line: "Pull Apollo leads straight into a sequence." },
  { name: "LinkedIn", category: "Lead sources", brand: "#0A66C2", line: "Send LinkedIn leads to the agent for a first call." },
  { name: "Meta Ads", category: "Ads & social", brand: "#0082FB", line: "Call every Facebook and Instagram lead form in minutes." },
  { name: "Google Ads", category: "Ads & social", brand: "#4285F4", line: "Follow up Google lead form enquiries the same day." },
  { name: "Zoho CRM", category: "CRM", brand: "#E42527", line: "Log calls and outcomes on the Zoho contact." },
  { name: "HubSpot", category: "CRM", brand: "#FF7A59", line: "Sync deals both ways with HubSpot." },
  { name: "Salesforce", category: "CRM", brand: "#00A1E0", line: "Push interested leads to Salesforce as opportunities." },
  { name: "Pipedrive", category: "CRM", brand: "#017737", line: "Move Pipedrive deals when a lead says yes." },
  { name: "Slack", category: "More", brand: "#E01E5A", line: "Get a Slack ping when a hot lead replies." },
  { name: "Notion", category: "More", brand: "var(--in-notion)", line: "Save call notes and summaries to Notion." },
  { name: "Stripe", category: "More", brand: "#635BFF", line: "Send a payment link right after a yes." },
  { name: "Shopify", category: "More", brand: "#95BF47", line: "Call back abandoned carts and new store leads." },
];

const FILTERS: ("All" | Category)[] = ["All", "Lead sources", "Ads & social", "CRM", "More"];

const THEME_CSS = themeVars(".in-root", {
  light: {
    "--in-bg": "radial-gradient(700px 320px at 90% 0%, rgba(31,122,58,0.08), transparent 55%), #fff",
    "--in-brand": "#1f7a3a",
    "--in-ink": "#122016",
    "--in-text2": "#374151",
    "--in-muted": "#6b7280",
    "--in-card": "#f4f7f2",
    "--in-tile": "#fff",
    "--in-line": "rgba(18,32,22,0.07)",
    "--in-chip": "#fff",
    "--in-chip-on": "#122016",
    "--in-chip-on-text": "#fff",
    "--in-notion": "#111111",
    "--in-glow-mix": "16%",
  },
  dark: {
    "--in-bg": "radial-gradient(700px 320px at 90% 0%, rgba(61,184,90,0.10), transparent 55%), #0b120e",
    "--in-brand": "#3db85a",
    "--in-ink": "#f2f7f3",
    "--in-text2": "#d5e0d8",
    "--in-muted": "#9aafa0",
    "--in-card": "#121a14",
    "--in-tile": "#1c271f",
    "--in-line": "rgba(255,255,255,0.08)",
    "--in-chip": "#121a14",
    "--in-chip-on": "#f2f7f3",
    "--in-chip-on-text": "#0b120e",
    "--in-notion": "#d5e0d8",
    "--in-glow-mix": "24%",
  },
});

const reveal = (i: number): { "data-reveal": string; style: CSSProperties } => ({
  "data-reveal": String(i),
  style: { transitionDelay: `${i * 60}ms` },
});

export default function IntegrationsSection() {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");
  const shown = filter === "All" ? INTEGRATIONS : INTEGRATIONS.filter((x) => x.category === filter);

  // Spotlight: the brand glow follows the pointer inside the card.
  const onMove = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
  };

  return (
    <section id="integrations" className="in-root" style={{ padding: "80px 24px", background: "var(--in-bg)" }}>
      <style>{THEME_CSS}</style>
      <div style={{ maxWidth: 960, margin: "0 auto" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12, flexWrap: "wrap" }}>
          <p
            {...reveal(0)}
            style={{
              ...reveal(0).style,
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: "0.12em",
              textTransform: "uppercase",
              color: "var(--in-brand)",
              margin: 0,
            }}
          >
            Integrations
          </p>
          <span className="in-note">
            <span className="in-note-dot" /> Rolling out next
          </span>
        </div>
        <h2
          {...reveal(0)}
          style={{
            ...reveal(0).style,
            fontFamily: "var(--font-display)",
            fontSize: "clamp(26px, 3.4vw, 38px)",
            fontWeight: 800,
            letterSpacing: "-0.035em",
            margin: "0 0 12px",
            maxWidth: 560,
            color: "var(--in-ink)",
          }}
        >
          Plug in the tools you already run
        </h2>
        <p {...reveal(1)} style={{ ...reveal(1).style, fontSize: 15, color: "var(--in-text2)", lineHeight: 1.7, maxWidth: 520, margin: "0 0 28px" }}>
          Pull leads in from your lead sources and ads, and push every win back to your CRM.
        </p>

        <div className="in-chips" role="tablist" aria-label="Filter integrations">
          {FILTERS.map((f) => {
            const count = f === "All" ? INTEGRATIONS.length : INTEGRATIONS.filter((x) => x.category === f).length;
            return (
              <button
                key={f}
                type="button"
                role="tab"
                aria-selected={filter === f}
                className={`in-chip${filter === f ? " is-on" : ""}`}
                onClick={() => setFilter(f)}
              >
                {f}
                <span className="in-count">{count}</span>
              </button>
            );
          })}
        </div>

        {/* key on the filter replays the enter animation each time the chips change the grid */}
        <div className="in-grid" key={filter}>
          {shown.map((item, i) => {
            const Logo = INTEGRATION_LOGOS[item.name];
            return (
              <article
                key={item.name}
                className="in-card"
                onPointerMove={onMove}
                style={{ ["--b" as string]: item.brand, animationDelay: `${i * 35}ms` } as CSSProperties}
              >
                <div className="in-top">
                  <span className="in-tile">{Logo ? <Logo size={28} /> : null}</span>
                  <span className="in-soon">Soon</span>
                </div>
                <p className="in-name">{item.name}</p>
                <p className="in-cat">{item.category}</p>
                <div className="in-more">
                  <div>
                    <p className="in-line">{item.line}</p>
                    <a
                      className="in-link"
                      href="#contact"
                      onClick={(e) => {
                        const el = document.getElementById("contact");
                        if (el) {
                          e.preventDefault();
                          el.scrollIntoView({ behavior: "smooth" });
                        }
                      }}
                    >
                      Notify me <IconArrowRight size={13} stroke={2} />
                    </a>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      <style>{`
        .in-note {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          font-size: 11.5px;
          font-weight: 600;
          color: var(--in-muted);
          background: var(--in-card);
          border-radius: 999px;
          padding: 3px 10px;
        }
        .in-note-dot { width: 6px; height: 6px; border-radius: 999px; background: #f59e0b; }
        .in-chips { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 18px; }
        .in-chip {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          font: inherit;
          font-size: 13px;
          font-weight: 600;
          color: var(--in-ink);
          background: var(--in-card);
          border: none;
          border-radius: 999px;
          padding: 6px 12px;
          cursor: pointer;
          transition: background 0.2s ease, color 0.2s ease;
        }
        .in-chip:hover { background: color-mix(in srgb, var(--in-card) 80%, var(--in-ink) 8%); }
        .in-chip:focus-visible, .in-link:focus-visible { outline: 2px solid var(--in-brand); outline-offset: 2px; }
        .in-chip.is-on { background: var(--in-chip-on); color: var(--in-chip-on-text); }
        .in-count { font-size: 11px; font-weight: 600; opacity: 0.6; }
        .in-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 12px;
        }
        .in-card {
          --mx: 50%;
          --my: 0%;
          position: relative;
          isolation: isolate;
          padding: 16px 16px 14px;
          border-radius: 18px;
          background: var(--in-card);
          overflow: hidden;
          animation: inEnter 0.35s cubic-bezier(.2,.8,.2,1) both;
          transition: background 0.25s ease-out, transform 0.25s ease-out;
        }
        .in-card::before {
          content: "";
          position: absolute;
          inset: 0;
          z-index: -1;
          background: radial-gradient(220px circle at var(--mx) var(--my), color-mix(in srgb, var(--b) var(--in-glow-mix), transparent), transparent 65%);
          opacity: 0;
          transition: opacity 0.25s ease-out;
        }
        .in-top { display: flex; align-items: flex-start; justify-content: space-between; }
        .in-tile {
          width: 46px;
          height: 46px;
          border-radius: 13px;
          background: var(--in-tile);
          box-shadow: 0 6px 14px -10px rgba(18,32,22,0.35);
          display: flex;
          align-items: center;
          justify-content: center;
          transition: transform 0.3s cubic-bezier(.2,.8,.2,1), box-shadow 0.3s ease-out;
        }
        .in-soon { font-size: 10.5px; font-weight: 600; color: var(--in-muted); letter-spacing: 0.02em; }
        .in-name {
          margin: 14px 0 0;
          font-family: var(--font-display);
          font-size: 15px;
          font-weight: 700;
          letter-spacing: -0.02em;
          color: var(--in-ink);
        }
        .in-cat { margin: 2px 0 0; font-size: 11.5px; font-weight: 500; color: var(--in-muted); }
        /* Touch screens (no hover): the line and link sit in the card, always visible. */
        .in-more { margin-top: 2px; }
        .in-line { margin: 10px 0 0; font-size: 12.5px; line-height: 1.45; color: var(--in-text2); }
        .in-link {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          margin-top: 8px;
          font-size: 12px;
          font-weight: 600;
          color: var(--b);
          text-decoration: none;
        }
        .in-link:hover { text-decoration: underline; }

        /* Mouse: fixed card height, and the line slides up over the category, so nothing in the grid moves. */
        @media (hover: hover) {
          .in-card { height: 176px; }
          .in-cat { transition: opacity 0.2s ease-out; }
          .in-more {
            position: absolute;
            left: 16px;
            right: 16px;
            bottom: 14px;
            opacity: 0;
            transform: translateY(10px);
            pointer-events: none;
            transition: opacity 0.25s ease-out, transform 0.28s cubic-bezier(.2,.8,.2,1);
          }
          .in-card:hover { background: color-mix(in srgb, var(--b) 6%, var(--in-card)); }
          .in-card:hover::before { opacity: 1; }
          .in-card:hover .in-tile {
            transform: translateY(-3px) scale(1.06) rotate(-4deg);
            box-shadow: 0 10px 20px -12px color-mix(in srgb, var(--b) 60%, transparent);
          }
          .in-card:hover .in-cat,
          .in-card:focus-within .in-cat { opacity: 0; }
          .in-card:hover .in-more,
          .in-card:focus-within .in-more { opacity: 1; transform: none; pointer-events: auto; }
        }
        @keyframes inEnter {
          from { opacity: 0; transform: translateY(8px) scale(0.98); }
          to { opacity: 1; transform: none; }
        }
        @media (prefers-reduced-motion: reduce) {
          .in-card { animation: none; }
          .in-card, .in-card::before, .in-tile, .in-more, .in-cat { transition: none; }
          .in-card:hover .in-tile { transform: none; }
          .in-more { transform: none !important; }
        }
        @media (max-width: 900px) {
          .in-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
        }
        @media (max-width: 640px) {
          .in-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
          .in-card { padding: 14px 12px 12px; }
          .in-chips { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; margin-right: -24px; padding-right: 24px; }
          .in-chips::-webkit-scrollbar { display: none; }
          .in-chip { flex-shrink: 0; }
        }
      `}</style>
    </section>
  );
}
