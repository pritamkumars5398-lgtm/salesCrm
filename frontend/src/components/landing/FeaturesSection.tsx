import type { ComponentType, CSSProperties } from "react";
import {
  IconBrain,
  IconBrandWhatsapp,
  IconCalendar,
  IconChartBar,
  IconCheck,
  IconLayoutKanban,
  IconListCheck,
  IconMail,
  IconPhone,
  IconRobot,
  IconUsers,
} from "@tabler/icons-react";
import { themeVars } from "@/components/landing/themeVars";

type Feature = {
  Icon: ComponentType<{ size?: number; stroke?: number }>;
  title: string;
  desc: string;
  /** Small muted line naming the services the product really uses (checked in the backend). */
  via?: string;
  area: string;
  Visual?: ComponentType;
};

const THEME_CSS = themeVars(".ft-root", {
  light: {
    "--ft-bg": "#fff",
    "--ft-brand": "#1f7a3a",
    "--ft-ink": "#122016",
    "--ft-text2": "#374151",
    "--ft-muted": "#7b8580",
    "--ft-card": "#f4f7f2",
    "--ft-hero": "linear-gradient(160deg, #eef6ef 0%, #f6f9f4 60%)",
    "--ft-tile": "rgba(31,122,58,0.10)",
    "--ft-line": "rgba(18,32,22,0.06)",
    "--ft-surface": "#fff",
    "--ft-bar": "rgba(31,122,58,0.22)",
    "--ft-shadow": "0 22px 40px -28px rgba(18,32,22,0.35)",
  },
  dark: {
    "--ft-bg": "#0b120e",
    "--ft-brand": "#3db85a",
    "--ft-ink": "#f2f7f3",
    "--ft-text2": "#d5e0d8",
    "--ft-muted": "#9aafa0",
    "--ft-card": "#121a14",
    "--ft-hero": "linear-gradient(160deg, #15241a 0%, #121a14 60%)",
    "--ft-tile": "rgba(61,184,90,0.14)",
    "--ft-line": "rgba(255,255,255,0.07)",
    "--ft-surface": "#1c271f",
    "--ft-bar": "rgba(61,184,90,0.30)",
    "--ft-shadow": "0 22px 40px -26px rgba(0,0,0,0.8)",
  },
});

/* ---------- mini visuals (static by default, animate on hover) ---------- */

function DraftVisual() {
  return (
    <div className="ft-vis ft-draft" aria-hidden>
      <div className="ft-chip">
        <IconMail size={12} stroke={2} /> To Priya · Clinic, Chennai
      </div>
      <div className="ft-bubble">
        <span className="ft-type">
          Hi Priya, saw your clinic just opened a second branch in Anna Nagar. Want new patients to get a reminder call the day before?
        </span>
        <span className="ft-caret" />
      </div>
      <div className="ft-meta">Drafted in a friendly tone · 2 s</div>
    </div>
  );
}

function SequenceVisual() {
  const steps = [
    { Icon: IconMail, label: "Email", day: "Day 1" },
    { Icon: IconBrandWhatsapp, label: "WhatsApp", day: "Day 2" },
    { Icon: IconPhone, label: "Call", day: "Day 4" },
  ];
  return (
    <div className="ft-vis ft-seq" aria-hidden>
      <div className="ft-track">
        <span className="ft-fill" />
      </div>
      <div className="ft-steps">
        {steps.map((s, i) => (
          <div key={s.label} className="ft-step" style={{ ["--i" as string]: i } as CSSProperties}>
            <span className="ft-node">
              <s.Icon size={14} stroke={2} />
            </span>
            <span className="ft-step-label">{s.label}</span>
            <span className="ft-step-day">{s.day}</span>
          </div>
        ))}
      </div>
      <div className="ft-stop">
        <IconCheck size={12} stroke={2.4} /> Lead replied on WhatsApp, call skipped
      </div>
    </div>
  );
}

const WAVE = [6, 12, 20, 14, 26, 18, 30, 22, 12, 24, 16, 28, 10, 18, 8, 14, 22, 12, 6, 10];

function VoiceVisual() {
  return (
    <div className="ft-vis ft-voice" aria-hidden>
      <div className="ft-live">
        <span className="ft-avatar">DS</span>
        <div style={{ minWidth: 0 }}>
          <p className="ft-live-name">Deepu Sharma</p>
          <p className="ft-live-sub">SR Enterprises · real call</p>
        </div>
        <span className="ft-live-pill">
          <span className="ft-live-dot" /> 02:06
        </span>
      </div>
      <div className="ft-wave">
        {WAVE.map((h, i) => (
          <span key={i} style={{ height: h, animationDelay: `${(i % 7) * 90}ms` }} />
        ))}
      </div>
      <div className="ft-lines">
        <p className="ft-say ft-say-ai">नमस्ते! क्या मेरी बात SR Enterprises से हो रही है?</p>
        <p className="ft-say ft-say-lead">हाँ, call का 30 मिनट set कर दीजिएगा।</p>
      </div>
      <div className="ft-summary">
        <b>Summary:</b> interested in a website and WhatsApp automation. 30-minute follow-up booked.
      </div>
    </div>
  );
}

/* ---------- data ---------- */

const FEATURES: Feature[] = [
  {
    Icon: IconBrain,
    title: "AI-powered outreach",
    desc: "Writes a personal message for every lead, in the tone that fits them.",
    area: "ai",
    Visual: DraftVisual,
  },
  {
    Icon: IconPhone,
    title: "Voice calls",
    desc: "Your AI agent calls leads in Hindi or English and writes a summary of every call.",
    via: "Runs on Vapi or Bland.ai",
    area: "voice",
    Visual: VoiceVisual,
  },
  {
    Icon: IconListCheck,
    title: "Smart sequences",
    desc: "Email, WhatsApp and calls on a schedule you set. Stops the moment a lead replies.",
    area: "seq",
    Visual: SequenceVisual,
  },
  {
    Icon: IconBrandWhatsapp,
    title: "WhatsApp outreach",
    desc: "Reach leads on the app they already check. Replies land in one inbox.",
    via: "Runs on Twilio",
    area: "wa",
  },
  {
    Icon: IconLayoutKanban,
    title: "Built-in CRM",
    desc: "Every lead from first touch to closed deal. Status updates itself as the agent works.",
    area: "crm",
  },
  {
    Icon: IconRobot,
    title: "Lead scraping",
    desc: "Pull leads from LinkedIn, Google Maps or websites. No CSV clean-up.",
    via: "Runs on Apify",
    area: "scrape",
  },
  {
    Icon: IconChartBar,
    title: "Activity analytics",
    desc: "See messages sent, calls made and replies. Know what converts.",
    area: "stats",
  },
  {
    Icon: IconCalendar,
    title: "Auto scheduling",
    desc: "Reaches each lead at a good local time, without you watching the clock.",
    area: "sched",
  },
  {
    Icon: IconUsers,
    title: "Multi-agent setup",
    desc: "One agent per campaign, region or product, each with its own setup.",
    area: "agents",
  },
];

const reveal = (i: number): { "data-reveal": string; style: CSSProperties } => ({
  "data-reveal": String(i),
  style: { transitionDelay: `${i * 60}ms` },
});

export default function FeaturesSection() {
  return (
    <section id="features" className="ft-root" style={{ padding: "80px 24px", background: "var(--ft-bg)" }}>
      <style>{THEME_CSS}</style>
      <div style={{ maxWidth: 960, margin: "0 auto" }}>
        <p
          {...reveal(0)}
          style={{
            ...reveal(0).style,
            fontSize: 12,
            fontWeight: 700,
            letterSpacing: "0.12em",
            textTransform: "uppercase",
            color: "var(--ft-brand)",
            margin: "0 0 12px",
          }}
        >
          Platform
        </p>
        <h2
          {...reveal(0)}
          style={{
            ...reveal(0).style,
            fontFamily: "var(--font-display)",
            fontSize: "clamp(26px, 3.4vw, 38px)",
            fontWeight: 800,
            letterSpacing: "-0.035em",
            margin: "0 0 12px",
            color: "var(--ft-ink)",
          }}
        >
          End to end outbound. One workspace.
        </h2>
        <p {...reveal(1)} style={{ ...reveal(1).style, fontSize: 15, color: "var(--ft-text2)", maxWidth: 520, lineHeight: 1.7, margin: "0 0 36px" }}>
          From finding leads to booking meetings, without stitching five tools together.
        </p>

        <div className="ft-grid">
          {FEATURES.map((f, i) => (
            <article
              key={f.title}
              className={`ft-card${f.Visual ? " is-hero" : ""}`}
              style={{ gridArea: f.area, animationDelay: `${i * 40}ms` }}
            >
              <div className="ft-head">
                <span className="ft-icon">
                  <f.Icon size={22} stroke={1.8} />
                </span>
                <div>
                  <p className="ft-title">{f.title}</p>
                  <p className="ft-desc">{f.desc}</p>
                  {f.via ? <p className="ft-via">{f.via}</p> : null}
                </div>
              </div>
              {f.Visual ? <f.Visual /> : null}
            </article>
          ))}
        </div>
      </div>

      <style>{`
        .ft-grid {
          display: grid;
          gap: 14px;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          grid-template-areas:
            "ai     ai     voice"
            "seq    seq    voice"
            "wa     crm    scrape"
            "stats  sched  agents";
        }
        .ft-card {
          position: relative;
          border-radius: 20px;
          background: var(--ft-card);
          padding: 22px;
          display: flex;
          flex-direction: column;
          gap: 18px;
          overflow: hidden;
          transition: transform 0.28s cubic-bezier(.2,.8,.2,1), box-shadow 0.28s ease-out;
        }
        .ft-card.is-hero { background: var(--ft-hero); }
        /* Distinct from Integrations: a green line draws across the top edge on hover. */
        .ft-card::after {
          content: "";
          position: absolute;
          left: 0;
          right: 0;
          top: 0;
          height: 2px;
          background: linear-gradient(90deg, transparent, var(--ft-brand), transparent);
          transform: scaleX(0);
          transform-origin: left;
          transition: transform 0.45s cubic-bezier(.2,.8,.2,1);
        }
        .ft-head { display: flex; gap: 14px; align-items: flex-start; }
        .ft-card:not(.is-hero) .ft-head { flex-direction: column; gap: 14px; }
        .ft-icon {
          flex-shrink: 0;
          width: 44px;
          height: 44px;
          border-radius: 13px;
          display: flex;
          align-items: center;
          justify-content: center;
          color: var(--ft-brand);
          background: var(--ft-tile);
          transition: background 0.25s ease-out, color 0.25s ease-out, transform 0.3s cubic-bezier(.2,.8,.2,1);
        }
        .ft-title {
          margin: 0;
          font-family: var(--font-display);
          font-size: 16px;
          font-weight: 700;
          letter-spacing: -0.015em;
          color: var(--ft-ink);
        }
        .ft-desc { margin: 6px 0 0; font-size: 13.5px; line-height: 1.6; color: var(--ft-text2); }
        .ft-via { margin: 8px 0 0; font-size: 11.5px; color: var(--ft-muted); }

        /* visuals */
        .ft-vis { margin-top: auto; }
        .ft-chip {
          display: inline-flex; align-items: center; gap: 6px;
          font-size: 11.5px; font-weight: 600; color: var(--ft-brand);
          background: var(--ft-surface);
          border-radius: 999px; padding: 4px 10px; margin-bottom: 10px;
        }
        .ft-bubble {
          position: relative;
          background: var(--ft-surface);
          border-radius: 16px 16px 16px 4px;
          padding: 12px 14px;
          font-size: 13.5px;
          line-height: 1.55;
          color: var(--ft-ink);
          box-shadow: var(--ft-shadow);
        }
        .ft-type { display: inline; }
        .ft-caret {
          display: inline-block; width: 2px; height: 14px; margin-left: 2px;
          vertical-align: -2px; background: var(--ft-brand); opacity: 0;
        }
        .ft-meta { margin-top: 8px; font-size: 11.5px; color: var(--ft-muted); }

        .ft-seq { position: relative; padding-top: 4px; }
        .ft-track {
          position: absolute; left: 16.66%; right: 16.66%; top: 21px; height: 2px;
          background: var(--ft-bar); border-radius: 2px; overflow: hidden;
        }
        .ft-fill {
          position: absolute; inset: 0; background: var(--ft-brand);
          transform: scaleX(0.5); transform-origin: left;
        }
        .ft-steps { position: relative; display: grid; grid-template-columns: repeat(3, 1fr); }
        .ft-step { display: flex; flex-direction: column; align-items: center; gap: 4px; }
        .ft-node {
          width: 34px; height: 34px; border-radius: 999px;
          display: flex; align-items: center; justify-content: center;
          background: var(--ft-surface); border: 1.5px solid var(--ft-brand); color: var(--ft-brand);
        }
        .ft-step:nth-child(-n+2) .ft-node { background: var(--ft-brand); color: #fff; }
        .ft-step:nth-child(3) { opacity: 0.45; }
        .ft-step:nth-child(3) .ft-node { border-style: dashed; }
        .ft-step-label { font-size: 12.5px; font-weight: 600; color: var(--ft-ink); }
        .ft-step-day { font-size: 11px; color: var(--ft-muted); }
        .ft-stop {
          display: flex; align-items: center; gap: 6px; justify-content: center;
          margin-top: 12px; font-size: 12px; font-weight: 600; color: var(--ft-brand);
        }

        .ft-voice { display: flex; flex-direction: column; gap: 12px; }
        .ft-live { display: flex; align-items: center; gap: 10px; }
        .ft-avatar {
          width: 36px; height: 36px; border-radius: 999px; flex-shrink: 0;
          display: flex; align-items: center; justify-content: center;
          font-size: 12px; font-weight: 700; color: var(--ft-brand); background: var(--ft-tile);
        }
        .ft-live-name { margin: 0; font-size: 13px; font-weight: 600; color: var(--ft-ink); }
        .ft-live-sub { margin: 1px 0 0; font-size: 11.5px; color: var(--ft-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .ft-live-pill {
          margin-left: auto; display: inline-flex; align-items: center; gap: 5px;
          font-size: 11.5px; font-weight: 600; color: var(--ft-brand);
          background: var(--ft-surface); border-radius: 999px; padding: 3px 9px;
          font-variant-numeric: tabular-nums;
        }
        .ft-live-dot { width: 6px; height: 6px; border-radius: 999px; background: #e5484d; }
        .ft-card:hover .ft-live-dot { animation: ftBlink 1s step-end infinite; opacity: 0.3; }
        .ft-wave {
          display: flex; align-items: center; gap: 3px; height: 40px;
          padding: 0 12px; border-radius: 12px; background: var(--ft-surface);
        }
        .ft-wave span { flex: 1; min-width: 2px; border-radius: 2px; background: var(--ft-brand); opacity: 0.75; transform-origin: center; }
        .ft-lines { display: flex; flex-direction: column; gap: 6px; }
        .ft-say { margin: 0; font-size: 12.5px; line-height: 1.45; padding: 8px 11px; border-radius: 12px; max-width: 92%; }
        .ft-say-ai { background: var(--ft-surface); color: var(--ft-ink); }
        .ft-say-lead { align-self: flex-end; background: var(--ft-brand); color: #fff; }
        .ft-summary { font-size: 12px; line-height: 1.5; color: var(--ft-text2); }
        .ft-summary b { color: var(--ft-ink); font-weight: 600; }

        /* hover (mouse only) */
        @media (hover: hover) {
          .ft-card:hover {
            transform: translateY(-4px);
            box-shadow: 0 24px 44px -26px color-mix(in srgb, var(--ft-brand) 55%, transparent);
          }
          .ft-card:hover::after { transform: scaleX(1); }
          .ft-card:hover .ft-icon { background: var(--ft-brand); color: #fff; transform: scale(1.06); }

          .ft-card:hover .ft-type { animation: ftType 1.6s steps(40, end) both; }
          .ft-card:hover .ft-caret { animation: ftBlink 0.8s step-end infinite; }

          .ft-card:hover .ft-fill { animation: ftFill 1.2s cubic-bezier(.2,.8,.2,1) both; }
          .ft-card:hover .ft-step { animation: ftPop 0.4s cubic-bezier(.2,.8,.2,1) both; animation-delay: calc(var(--i) * 220ms); }
          .ft-card:hover .ft-step:nth-child(3) { animation: none; }
          .ft-card:hover .ft-stop { animation: ftRise 0.35s ease-out 0.7s both; }

          .ft-card:hover .ft-wave span { animation: ftWave 0.9s ease-in-out infinite alternate; }
        }
        @keyframes ftType {
          from { clip-path: inset(0 100% 0 0); }
          to { clip-path: inset(0 0 0 0); }
        }
        @keyframes ftBlink { 50% { opacity: 1; } }
        @keyframes ftFill { from { transform: scaleX(0); } to { transform: scaleX(0.5); } }
        @keyframes ftPop { from { transform: scale(0.8); opacity: 0.3; } to { transform: none; opacity: 1; } }
        @keyframes ftRise { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
        @keyframes ftWave { from { transform: scaleY(0.35); } to { transform: scaleY(1.1); } }

        @media (prefers-reduced-motion: reduce) {
          .ft-card, .ft-card::after, .ft-icon { transition: none; }
          .ft-card:hover { transform: none; }
          .ft-card:hover *, .ft-card:hover .ft-type { animation: none !important; }
        }

        /* tablet */
        @media (max-width: 900px) {
          .ft-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
            grid-template-areas:
              "ai     ai"
              "seq    voice"
              "wa     crm"
              "scrape stats"
              "sched  agents";
          }
        }
        /* phone */
        @media (max-width: 600px) {
          .ft-grid {
            grid-template-columns: minmax(0, 1fr);
            grid-template-areas: "ai" "voice" "seq" "wa" "crm" "scrape" "stats" "sched" "agents";
            gap: 12px;
          }
          .ft-card { padding: 18px; }
          .ft-card:not(.is-hero) .ft-head { flex-direction: row; }
          .ft-card:not(.is-hero) .ft-icon { width: 40px; height: 40px; }
        }
      `}</style>
    </section>
  );
}
