"use client";
import type { CSSProperties } from "react";
import { themeVars } from "@/components/landing/themeVars";
import { IconBrandWhatsapp, IconInbox, IconMail, IconMessage, IconPhone, type Icon } from "@tabler/icons-react";

const BRAND = "var(--ch-brand)";
const INK = "var(--ch-ink)";

/** Light values are the original colours; dark follows the site dark palette. --ch-g / --ch-k are rgb triplets for tints. */
const THEME_CSS = themeVars(".ch-root", {
  light: {
    "--ch-bg": "transparent",
    "--ch-brand": "#1f7a3a",
    "--ch-ink": "#122016",
    "--ch-text2": "#374151",
    "--ch-muted": "#6b7280",
    "--ch-surface": "#fff",
    "--ch-soon": "#fafbfa",
    "--ch-warn": "#b45309",
    "--ch-g": "31, 122, 58",
    "--ch-k": "18, 32, 22",
    "--ch-shadow": "0 6px 14px -10px rgba(18,32,22,0.4)",
  },
  dark: {
    "--ch-bg": "#0b120e",
    "--ch-brand": "#3db85a",
    "--ch-ink": "#f2f7f3",
    "--ch-text2": "#d5e0d8",
    "--ch-muted": "#9aafa0",
    "--ch-surface": "#121a14",
    "--ch-soon": "#0f1712",
    "--ch-warn": "#fbbf24",
    "--ch-g": "61, 184, 90",
    "--ch-k": "255, 255, 255",
    "--ch-shadow": "0 6px 14px -10px rgba(0,0,0,0.6)",
  },
});

type Channel = {
  Icon: Icon;
  title: string;
  line: string;
  detail: string[];
  soon?: boolean;
};

const CHANNELS: Channel[] = [
  {
    Icon: IconMail,
    title: "Email",
    line: "Personal emails that follow up for you, and stop the moment a lead replies.",
    detail: ["Sequences", "Stops on reply"],
  },
  {
    Icon: IconBrandWhatsapp,
    title: "WhatsApp",
    line: "Chat where your leads already are, with templates and two-way replies.",
    detail: ["Templates", "Two-way chat"],
  },
  {
    Icon: IconPhone,
    title: "Voice",
    line: "AI calls that qualify the lead and book the meeting, with every call recorded.",
    detail: ["AI agent", "Recordings"],
  },
  {
    Icon: IconMessage,
    title: "SMS",
    line: "Text reminders and quick replies for leads who don't open email.",
    detail: ["Reminders", "Replies"],
    soon: true,
  },
];

const reveal = (i: number): { "data-reveal": string; style: CSSProperties } => ({
  "data-reveal": String(i),
  style: { transitionDelay: `${i * 60}ms` },
});

export default function ChannelsSection() {
  return (
    <section id="channels" className="ch-root" style={{ padding: "72px 24px", background: "var(--ch-bg)" }}>
      <style>{THEME_CSS}</style>
      <div style={{ maxWidth: 960, margin: "0 auto" }}>
        <div className="ch-head">
          <div style={{ minWidth: 0 }}>
            <p
              {...reveal(0)}
              style={{
                ...reveal(0).style,
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                color: BRAND,
                margin: "0 0 12px",
              }}
            >
              Channels
            </p>
            <h2
              {...reveal(0)}
              style={{
                ...reveal(0).style,
                fontFamily: "var(--font-display)",
                fontSize: "clamp(26px, 3.4vw, 38px)",
                fontWeight: 800,
                letterSpacing: "-0.035em",
                lineHeight: 1.15,
                margin: "0 0 12px",
                maxWidth: 560,
                color: INK,
              }}
            >
              Reach leads where they already respond
            </h2>
            <p
              {...reveal(1)}
              style={{ ...reveal(1).style, fontSize: 15, color: "var(--ch-text2)", lineHeight: 1.7, maxWidth: 480, margin: 0 }}
            >
              One agent. Multiple channels. One inbox when they reply.
            </p>
          </div>
          <InboxVisual />
        </div>

        <div className="ch-grid">
          {CHANNELS.map((c, i) => (
            <article key={c.title} {...reveal(i)} className={`ch-card${c.soon ? " ch-card--soon" : ""}`} style={reveal(i).style}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <span className="ch-icon">
                  <c.Icon size={24} stroke={1.7} />
                </span>
                {c.soon && <span className="ch-pill">Coming soon</span>}
              </div>
              <h3 className="ch-title">{c.title}</h3>
              <p className="ch-line">{c.line}</p>
              <div className="ch-detail">
                {c.detail.map((d) => (
                  <span key={d}>{d}</span>
                ))}
              </div>
            </article>
          ))}
        </div>
      </div>

      <style>{`
        .ch-head {
          display: flex;
          align-items: flex-end;
          justify-content: space-between;
          gap: 32px;
          margin-bottom: 36px;
        }
        .ch-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 14px;
        }
        .ch-card {
          display: flex;
          flex-direction: column;
          padding: 22px 18px 20px;
          border-radius: 18px;
          background: var(--ch-surface);
          box-shadow: 0 1px 2px rgba(var(--ch-k), 0.04);
          transition: transform 0.25s ease, box-shadow 0.25s ease;
        }
        .ch-card:hover {
          transform: translateY(-4px);
          box-shadow: 0 18px 36px -22px rgba(var(--ch-g), 0.45);
        }
        .ch-icon {
          width: 48px;
          height: 48px;
          border-radius: 14px;
          display: flex;
          align-items: center;
          justify-content: center;
          background: rgba(var(--ch-g), 0.1);
          color: ${BRAND};
        }
        .ch-title {
          margin: 18px 0 6px;
          font-family: var(--font-display);
          font-size: 18px;
          font-weight: 700;
          letter-spacing: -0.02em;
          color: ${INK};
        }
        .ch-line {
          margin: 0;
          font-size: 14px;
          line-height: 1.55;
          color: var(--ch-text2);
          flex: 1;
        }
        .ch-detail {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          margin-top: 18px;
          padding-top: 14px;
          border-top: 1px dashed rgba(var(--ch-k), 0.1);
        }
        .ch-detail span {
          font-size: 11.5px;
          font-weight: 600;
          color: ${BRAND};
          background: rgba(var(--ch-g), 0.07);
          border-radius: 999px;
          padding: 4px 8px;
          white-space: nowrap;
        }
        .ch-pill {
          font-size: 11px;
          font-weight: 700;
          color: var(--ch-warn);
          background: rgba(245, 166, 35, 0.14);
          border-radius: 999px;
          padding: 4px 10px;
        }
        .ch-card--soon { background: var(--ch-soon); }
        .ch-card--soon .ch-icon { background: rgba(var(--ch-k), 0.06); color: var(--ch-muted); }
        .ch-card--soon .ch-title,
        .ch-card--soon .ch-line { color: var(--ch-muted); }
        .ch-card--soon .ch-detail span { color: var(--ch-muted); background: rgba(var(--ch-k), 0.05); }
        .ch-card--soon:hover { box-shadow: none; transform: none; }

        @media (max-width: 1000px) {
          .ch-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
        @media (max-width: 760px) {
          .ch-inbox { display: none !important; }
        }
        @media (max-width: 560px) {
          .ch-grid { grid-template-columns: 1fr; }
        }
      `}</style>
    </section>
  );
}

/** Small "one inbox" picture: three channel chips flowing into an inbox card. */
function InboxVisual() {
  const chips = [
    { Icon: IconMail, y: 14 },
    { Icon: IconBrandWhatsapp, y: 62 },
    { Icon: IconPhone, y: 110 },
  ];
  return (
    <div className="ch-inbox" aria-hidden style={{ position: "relative", width: 300, height: 150, flexShrink: 0 }}>
      <svg width="300" height="150" style={{ position: "absolute", inset: 0 }}>
        {chips.map((c, i) => (
          <path
            key={i}
            d={`M 50 ${c.y + 16} C 110 ${c.y + 16}, 120 75, 168 75`}
            fill="none"
            stroke="rgba(var(--ch-g), 0.35)"
            strokeWidth="1.5"
            strokeDasharray="4 5"
          />
        ))}
      </svg>
      {chips.map((c, i) => (
        <span
          key={i}
          style={{
            position: "absolute",
            left: 16,
            top: c.y,
            width: 34,
            height: 34,
            borderRadius: 11,
            background: "var(--ch-surface)",
            boxShadow: "var(--ch-shadow)",
            color: BRAND,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <c.Icon size={17} stroke={1.7} />
        </span>
      ))}
      <div
        style={{
          position: "absolute",
          left: 168,
          top: 42,
          width: 128,
          padding: "10px 12px",
          borderRadius: 14,
          background: "var(--ch-surface)",
          boxShadow: "0 16px 30px -20px rgba(var(--ch-g), 0.55)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 6, color: BRAND, fontSize: 12, fontWeight: 700 }}>
          <IconInbox size={16} stroke={1.8} />
          One inbox
        </div>
        <p style={{ margin: "6px 0 0", fontSize: 11.5, color: INK }}>
          <b style={{ fontWeight: 700 }}>3</b> new replies
        </p>
        <span style={{ display: "block", marginTop: 7, height: 4, borderRadius: 4, background: "rgba(var(--ch-g), 0.15)" }}>
          <span style={{ display: "block", width: "62%", height: 4, borderRadius: 4, background: BRAND }} />
        </span>
      </div>
    </div>
  );
}
