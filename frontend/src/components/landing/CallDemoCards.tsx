"use client";
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { themeVars } from "@/components/landing/themeVars";
import { IconPlayerPlayFilled, IconPlayerPauseFilled, IconFlame } from "@tabler/icons-react";

const BRAND = "var(--cd-brand)";
const INK = "var(--cd-ink)";
const LINE = "rgba(var(--cd-k), 0.08)";
/**
 * Light values are the original colours; dark follows the site dark palette (globals.css).
 * Scoped to #demos so the section heading and background in Landing.tsx follow too.
 * --cd-g / --cd-k are rgb triplets for tints and lines.
 */
const THEME_CSS = themeVars("#demos", {
  light: {
    "--cd-section": "#f4f7f2",
    "--cd-brand": "#1f7a3a",
    "--cd-play-hover": "#176530",
    "--cd-ink": "#122016",
    "--cd-text2": "#374151",
    "--cd-text3": "#4b5563",
    "--cd-muted": "#6b7280",
    "--cd-surface": "#fff",
    "--cd-hover": "#f6f8f6",
    "--cd-bar": "#dfe3e0",
    "--cd-dotc": "#c4c9c5",
    "--cd-warn": "#b45309",
    "--cd-ai": "#eef6ef",
    "--cd-lead": "#f4f2ed",
    "--cd-g": "31, 122, 58",
    "--cd-k": "18, 32, 22",
  },
  dark: {
    "--cd-section": "#0b120e",
    "--cd-brand": "#3db85a",
    "--cd-play-hover": "#5ed078",
    "--cd-ink": "#f2f7f3",
    "--cd-text2": "#d5e0d8",
    "--cd-text3": "#b7c6bb",
    "--cd-muted": "#9aafa0",
    "--cd-surface": "#121a14",
    "--cd-hover": "#18221b",
    "--cd-bar": "#2c3a30",
    "--cd-dotc": "#4a5a4f",
    "--cd-warn": "#fbbf24",
    "--cd-ai": "rgba(61, 184, 90, 0.12)",
    "--cd-lead": "#1c271f",
    "--cd-g": "61, 184, 90",
    "--cd-k": "255, 255, 255",
  },
});

type Turn = { role: "ai" | "lead"; text: string; at: number };

export type CallDemo = {
  id: string;
  company: string;
  person: string;
  industry: string;
  city: string;
  durationSec: number;
  outcome: string;
  summary: string;
  tags: string[];
  audioSrc: string;
  wave: number[];
  turns: Turn[];
};

/**
 * Real CRM call recordings: Deepu Bhai, Rajdeep Kumar, Deepu Sharma
 * (downloaded from Plivo into /public/demos).
 */
export const CALL_DEMOS: CallDemo[] = [
  {
    id: "deepu-bhai-deeputech",
    company: "DeepuTech",
    person: "Deepu Bhai",
    industry: "Software / services",
    city: "India",
    durationSec: 173,
    outcome: "Interested",
    summary:
      "Talked through WhatsApp lead flow and manual appointment booking, then asked for demo details on WhatsApp and confirmed the number.",
    tags: ["Demo asked", "Details sent on WhatsApp"],
    audioSrc: "/demos/deepu-bhai-deeputech.mp3",
    wave: [0.25, 0.4, 0.55, 0.7, 0.45, 0.35, 0.6, 0.8, 0.5, 0.4, 0.55, 0.35, 0.65, 0.75, 0.5, 0.3, 0.45, 0.6, 0.85, 0.55, 0.4, 0.5, 0.35, 0.7, 0.55, 0.4, 0.3, 0.5, 0.65, 0.45, 0.55, 0.7, 0.4, 0.35, 0.5, 0.6, 0.45, 0.7, 0.55, 0.3, 0.5, 0.65],
    turns: [
      { role: "ai", at: 0, text: "गुड आफ्टरनून जी!" },
      { role: "lead", at: 3, text: "Hello." },
      { role: "ai", at: 6, text: "जी, hello! आप कैसे हैं?" },
      { role: "lead", at: 10, text: "जी, बढ़िया।" },
      { role: "ai", at: 14, text: "DeepuTech में आपके यहाँ काम किस तरह चल रहा है, अभी सबसे ज्यादा leads कैसे आ रहे हैं?" },
      { role: "lead", at: 28, text: "अभी तो leads के through आ रहे हैं।" },
      { role: "lead", at: 55, text: "WhatsApp, WhatsApp." },
      { role: "lead", at: 95, text: "Appointment booking." },
      { role: "lead", at: 130, text: "Send me on WhatsApp." },
      { role: "ai", at: 145, text: "मैंने WhatsApp पर details और quick demo link भेज दिया है।" },
    ],
  },
  {
    id: "rajdeep-cloths-145",
    company: "Cloths Garments",
    person: "Rajdeep Kumar",
    industry: "Apparel / retail",
    city: "India",
    durationSec: 145,
    outcome: "Exploring",
    summary:
      "Discussed WhatsApp appointment volume (10 to 15 a day) and manual confirmations, and stayed on for the full automation pitch.",
    tags: ["Heard full pitch", "WhatsApp booking"],
    audioSrc: "/demos/rajdeep-cloths-145.mp3",
    wave: [0.3, 0.5, 0.4, 0.65, 0.55, 0.35, 0.7, 0.45, 0.55, 0.8, 0.4, 0.3, 0.6, 0.75, 0.5, 0.35, 0.45, 0.65, 0.55, 0.4, 0.7, 0.5, 0.35, 0.55, 0.45, 0.3, 0.6, 0.5, 0.4, 0.55, 0.7, 0.45, 0.35, 0.5, 0.6, 0.4, 0.55, 0.75, 0.5, 0.35],
    turns: [
      { role: "ai", at: 0, text: "नमस्ते जी! मैं Divya, Difmo Software Company से बोल रही हूँ। अभी दो मिनट बात हो सकती है?" },
      { role: "lead", at: 8, text: "हाँ, हो सकती है।" },
      { role: "lead", at: 18, text: "Appointments." },
      { role: "ai", at: 25, text: "Cloths Garments के लिए WhatsApp पर appointment booking को automated करके customers को instantly confirm करा देते हैं।" },
      { role: "lead", at: 42, text: "10 से 15." },
      { role: "lead", at: 70, text: "अभी manual confirm करते हैं।" },
      { role: "lead", at: 95, text: "हाँ, बताओ।" },
      { role: "ai", at: 110, text: "हम 24/7 automated WhatsApp booking सिस्टम बनाते हैं जो appointments automatically confirm कर देते हैं।" },
    ],
  },
  {
    id: "deepu-sharma-sr",
    company: "SR Enterprises",
    person: "Deepu Sharma",
    industry: "Local business",
    city: "India",
    durationSec: 126,
    outcome: "Interested",
    summary:
      "No website yet. Asked for a professional site and WhatsApp automation, and requested a 30-minute follow-up call.",
    tags: ["Follow-up booked", "Website + WhatsApp"],
    audioSrc: "/demos/deepu-sharma-sr.mp3",
    wave: [0.2, 0.35, 0.55, 0.4, 0.7, 0.45, 0.3, 0.65, 0.8, 0.5, 0.35, 0.55, 0.9, 0.6, 0.4, 0.25, 0.5, 0.75, 0.55, 0.35, 0.6, 0.45, 0.7, 0.5, 0.3, 0.55, 0.4, 0.65, 0.5, 0.35, 0.25, 0.45, 0.7, 0.55, 0.4, 0.6, 0.5, 0.35, 0.7, 0.45],
    turns: [
      { role: "ai", at: 0, text: "नमस्ते! मैं प्रिया बोल रही हूँ DIFMO से। क्या मेरी बात SR Enterprises से हो रही है?" },
      { role: "lead", at: 6, text: "Yeah." },
      { role: "ai", at: 10, text: "क्या मेरी बात मिस्टर दीपू शर्मा से हो रही है?" },
      { role: "lead", at: 16, text: "जी।" },
      { role: "lead", at: 40, text: "अभी कोई platform नहीं है। मैं सोच रहा था website के लिए।" },
      { role: "ai", at: 55, text: "हम custom website बनाते हैं, साथ ही WhatsApp automation भी करते हैं।" },
      { role: "lead", at: 95, text: "हाँ, call का 30 मिनट set कर दीजिएगा।" },
    ],
  },
];

function fmt(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

/** "3 calls · 7.4 min · 2 interested", worked out from the data above. */
export function callStats(demos: CallDemo[]) {
  const totalMin = demos.reduce((s, d) => s + d.durationSec, 0) / 60;
  const interested = demos.filter((d) => d.outcome.toLowerCase() === "interested").length;
  return { calls: demos.length, minutes: totalMin.toFixed(1), interested };
}

export default function CallDemoCards() {
  const [sel, setSel] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(CALL_DEMOS[0].durationSec);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // One shared audio element, so only one call can ever play at a time.
  useEffect(() => {
    const a = new Audio();
    a.preload = "metadata";
    a.src = CALL_DEMOS[0].audioSrc;
    audioRef.current = a;
    const onTime = () => setT(a.currentTime);
    const onMeta = () => {
      if (Number.isFinite(a.duration) && a.duration > 0) setDur(a.duration);
    };
    const onEnded = () => {
      setPlaying(false);
      setT(0);
    };
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    a.addEventListener("timeupdate", onTime);
    a.addEventListener("loadedmetadata", onMeta);
    a.addEventListener("ended", onEnded);
    a.addEventListener("play", onPlay);
    a.addEventListener("pause", onPause);
    return () => {
      a.pause();
      a.removeEventListener("timeupdate", onTime);
      a.removeEventListener("loadedmetadata", onMeta);
      a.removeEventListener("ended", onEnded);
      a.removeEventListener("play", onPlay);
      a.removeEventListener("pause", onPause);
      audioRef.current = null;
    };
  }, []);

  const play = () => {
    const a = audioRef.current;
    if (!a) return;
    if (a.ended) a.currentTime = 0;
    a.play().catch(() => {
      /* autoplay / gesture quirks */
    });
  };

  const toggle = () => {
    const a = audioRef.current;
    if (!a) return;
    if (playing) a.pause();
    else play();
  };

  const pick = (i: number) => {
    const a = audioRef.current;
    if (!a) return;
    if (i === sel) {
      toggle();
      return;
    }
    a.pause();
    a.src = CALL_DEMOS[i].audioSrc;
    setSel(i);
    setT(0);
    setDur(CALL_DEMOS[i].durationSec);
    play();
  };

  const seekTo = (frac: number) => {
    const a = audioRef.current;
    if (!a) return;
    const next = Math.max(0, Math.min(1, frac)) * dur;
    a.currentTime = next;
    setT(next);
  };

  const demo = CALL_DEMOS[sel];
  const progress = dur > 0 ? Math.min(1, t / dur) : 0;
  const stats = callStats(CALL_DEMOS);

  // Transcript: the line being spoken now and the two before it.
  const spoken = demo.turns.filter((x) => x.at <= t);
  const shown = spoken.length >= 3 ? spoken.slice(-3) : demo.turns.slice(0, 3);
  const live = spoken[spoken.length - 1];

  const onWaveClick = (e: MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    seekTo((e.clientX - r.left) / r.width);
  };
  const onWaveKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowRight") seekTo((t + 5) / dur);
    else if (e.key === "ArrowLeft") seekTo((t - 5) / dur);
    else return;
    e.preventDefault();
  };

  return (
    <div>
      <style>{THEME_CSS}</style>
      <div className="cd-stats">
        <span><b>{stats.calls}</b> calls</span>
        <span className="cd-dot" />
        <span><b>{stats.minutes}</b> min</span>
        <span className="cd-dot" />
        <span><b>{stats.interested}</b> interested</span>
      </div>

      <div className="cd-grid">
        {/* Featured player */}
        <article className="cd-player" aria-live="polite">
          <header className="cd-head">
            <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
              <span className="cd-avatar cd-avatar--lg">{initials(demo.person)}</span>
              <div style={{ minWidth: 0 }}>
                <p className="cd-company">{demo.company}</p>
                <p className="cd-sub">
                  {demo.person} · {demo.industry}
                </p>
              </div>
            </div>
            <span className="cd-status">
              <IconFlame size={12} /> {demo.outcome}
            </span>
          </header>

          <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 22 }}>
            <button type="button" onClick={toggle} className="cd-play" aria-label={playing ? "Pause call" : "Play call"}>
              {playing ? <IconPlayerPauseFilled size={18} /> : <IconPlayerPlayFilled size={18} />}
            </button>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                className="cd-wave"
                role="slider"
                tabIndex={0}
                aria-label="Seek in call"
                aria-valuemin={0}
                aria-valuemax={Math.round(dur)}
                aria-valuenow={Math.round(t)}
                aria-valuetext={`${fmt(t)} of ${fmt(dur)}`}
                onClick={onWaveClick}
                onKeyDown={onWaveKey}
              >
                {demo.wave.map((h, i) => (
                  <span
                    key={i}
                    style={{
                      height: `${Math.max(14, h * 100)}%`,
                      background: (i + 0.5) / demo.wave.length <= progress ? BRAND : "var(--cd-bar)",
                    }}
                  />
                ))}
              </div>
              <div className="cd-times">
                <span>{fmt(t)}</span>
                <span>{fmt(dur)}</span>
              </div>
            </div>
          </div>

          <p className="cd-summary">{demo.summary}</p>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 12 }}>
            {demo.tags.map((tag) => (
              <span key={tag} className="cd-tag">
                {tag}
              </span>
            ))}
          </div>

          <div className="cd-transcript">
            <p className="cd-label">Transcript</p>
            {shown.map((turn) => (
              <div
                key={`${demo.id}-${turn.at}`}
                className={`cd-bubble cd-bubble--${turn.role}${live && turn.at === live.at && playing ? " is-live" : ""}`}
              >
                <span className="cd-who">{turn.role === "ai" ? "AI agent" : demo.person}</span>
                {turn.text}
              </div>
            ))}
          </div>
        </article>

        {/* Call list */}
        <aside className="cd-list">
          <p className="cd-label" style={{ padding: "4px 6px 8px" }}>
            From your voice inbox
          </p>
          {CALL_DEMOS.map((d, i) => {
            const isSel = i === sel;
            const isPlaying = isSel && playing;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => pick(i)}
                className={`cd-row${isSel ? " is-sel" : ""}`}
                aria-pressed={isSel}
                aria-label={`${isPlaying ? "Pause" : "Play"} call with ${d.company}`}
              >
                <span className="cd-avatar">{initials(d.person)}</span>
                <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                  <span className="cd-row-company">{d.company}</span>
                  <span className="cd-row-sub">
                    <span className="cd-status-dot" style={{ background: d.outcome === "Interested" ? BRAND : "#f59e0b" }} />
                    {d.outcome} · {d.person}
                  </span>
                </span>
                {isPlaying ? (
                  <span className="cd-eq" aria-hidden>
                    {[0, 1, 2, 3].map((n) => (
                      <span key={n} style={{ animationDelay: `${n * 0.13}s` }} />
                    ))}
                  </span>
                ) : (
                  <span className="cd-dur">{fmt(d.durationSec)}</span>
                )}
              </button>
            );
          })}
        </aside>
      </div>

      <style>{`
        .cd-stats {
          display: inline-flex;
          align-items: center;
          gap: 10px;
          margin-bottom: 18px;
          padding: 7px 14px;
          border-radius: 999px;
          background: var(--cd-surface);
          font-size: 13px;
          color: var(--cd-text2);
        }
        .cd-stats b { font-weight: 700; color: ${INK}; }
        .cd-dot { width: 3px; height: 3px; border-radius: 999px; background: var(--cd-dotc); }
        .cd-grid {
          display: grid;
          grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr);
          gap: 16px;
          align-items: start;
        }
        .cd-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
        .cd-player {
          background: var(--cd-surface);
          border-radius: 20px;
          padding: 24px;
        }
        .cd-avatar {
          width: 38px;
          height: 38px;
          flex-shrink: 0;
          border-radius: 999px;
          background: rgba(var(--cd-g), 0.1);
          color: ${BRAND};
          display: inline-flex;
          align-items: center;
          justify-content: center;
          font-size: 12.5px;
          font-weight: 700;
        }
        .cd-avatar--lg { width: 46px; height: 46px; font-size: 14px; }
        .cd-company {
          margin: 0;
          font-family: var(--font-display);
          font-size: 20px;
          font-weight: 700;
          letter-spacing: -0.02em;
          color: ${INK};
        }
        .cd-sub { margin: 3px 0 0; font-size: 13px; color: var(--cd-text3); }
        .cd-status {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          flex-shrink: 0;
          font-size: 11.5px;
          font-weight: 700;
          color: var(--cd-warn);
          background: rgba(245,166,35,0.14);
          border-radius: 999px;
          padding: 4px 10px;
        }
        .cd-play {
          width: 52px;
          height: 52px;
          flex-shrink: 0;
          border-radius: 999px;
          border: none;
          cursor: pointer;
          background: ${BRAND};
          color: #ffffff;
          display: flex;
          align-items: center;
          justify-content: center;
          transition: transform 0.15s ease, background 0.2s ease;
        }
        .cd-play:hover { background: var(--cd-play-hover); }
        .cd-play:active { transform: scale(0.96); }
        .cd-wave {
          height: 64px;
          display: flex;
          align-items: center;
          gap: 3px;
          cursor: pointer;
          border-radius: 8px;
          outline: none;
        }
        .cd-wave:focus-visible { box-shadow: 0 0 0 2px rgba(var(--cd-g), 0.35); }
        .cd-wave span {
          flex: 1;
          border-radius: 3px;
          transition: background 0.15s linear;
        }
        .cd-times {
          display: flex;
          justify-content: space-between;
          margin-top: 6px;
          font-family: var(--font-mono);
          font-size: 11.5px;
          color: var(--cd-muted);
        }
        .cd-summary { margin: 20px 0 0; font-size: 14.5px; line-height: 1.6; color: ${INK}; }
        .cd-tag {
          font-size: 11.5px;
          font-weight: 600;
          color: ${BRAND};
          background: rgba(var(--cd-g), 0.09);
          border-radius: 999px;
          padding: 3px 10px;
        }
        .cd-label {
          margin: 0;
          font-size: 10.5px;
          font-weight: 700;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          color: var(--cd-muted);
        }
        .cd-transcript {
          margin-top: 22px;
          padding-top: 18px;
          border-top: 1px solid ${LINE};
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .cd-transcript .cd-label { margin-bottom: 2px; }
        .cd-bubble {
          max-width: 82%;
          padding: 9px 13px;
          border-radius: 14px;
          font-size: 13.5px;
          line-height: 1.5;
          color: ${INK};
          animation: cdIn 0.3s ease;
        }
        .cd-bubble--ai { align-self: flex-start; background: var(--cd-ai); border-bottom-left-radius: 4px; }
        .cd-bubble--lead { align-self: flex-end; background: var(--cd-lead); border-bottom-right-radius: 4px; }
        .cd-bubble.is-live { box-shadow: inset 0 0 0 1px rgba(var(--cd-g), 0.3); }
        .cd-who { display: block; font-size: 10.5px; font-weight: 700; color: var(--cd-muted); margin-bottom: 2px; }
        .cd-bubble--ai .cd-who { color: ${BRAND}; }
        .cd-list {
          background: var(--cd-surface);
          border-radius: 20px;
          padding: 12px;
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        .cd-row {
          display: flex;
          align-items: center;
          gap: 12px;
          width: 100%;
          padding: 10px;
          border-radius: 14px;
          border: none;
          background: transparent;
          cursor: pointer;
          font: inherit;
          transition: background 0.15s ease;
        }
        .cd-row:hover { background: var(--cd-hover); }
        .cd-row.is-sel { background: rgba(var(--cd-g), 0.10); }
        .cd-row:focus-visible { outline: 2px solid ${BRAND}; outline-offset: 2px; }
        .cd-row-company { display: block; font-size: 14px; font-weight: 700; color: ${INK}; }
        .cd-row-sub { display: flex; align-items: center; gap: 6px; margin-top: 2px; font-size: 12px; color: var(--cd-text3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .cd-status-dot { width: 7px; height: 7px; border-radius: 999px; flex-shrink: 0; }
        .cd-dur { font-family: var(--font-mono); font-size: 12px; color: var(--cd-text3); }
        .cd-eq { display: inline-flex; align-items: center; gap: 2px; height: 16px; width: 28px; justify-content: flex-end; }
        .cd-eq span {
          width: 3px;
          height: 100%;
          border-radius: 2px;
          background: ${BRAND};
          transform-origin: center;
          animation: cdEq 0.8s ease-in-out infinite;
        }
        @keyframes cdEq {
          0%, 100% { transform: scaleY(0.3); }
          50% { transform: scaleY(1); }
        }
        @keyframes cdIn {
          from { opacity: 0; transform: translateY(4px); }
          to { opacity: 1; transform: none; }
        }
        @media (prefers-reduced-motion: reduce) {
          .cd-eq span, .cd-bubble { animation: none; }
        }
        @media (max-width: 860px) {
          .cd-grid { grid-template-columns: 1fr; }
        }
        @media (max-width: 480px) {
          .cd-head { flex-direction: column-reverse; align-items: flex-start; }
          .cd-player { padding: 18px; }
          .cd-play { width: 46px; height: 46px; }
          .cd-wave { height: 52px; gap: 2px; }
          .cd-bubble { max-width: 92%; }
        }
      `}</style>
    </div>
  );
}
