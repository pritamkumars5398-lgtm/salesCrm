"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { IconPlayerPlayFilled, IconPlayerPauseFilled, IconFlame, IconPhone } from "@tabler/icons-react";

const BRAND = "#1f7a3a";
const INK = "#122016";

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
  audioSrc: string;
  wave: number[];
  turns: Turn[];
};

/** Static “saved interested” call demos for the marketing site. */
export const CALL_DEMOS: CallDemo[] = [
  {
    id: "hotel-ease",
    company: "Lakeview Residency",
    person: "Ankit Mehra",
    industry: "Hotels",
    city: "Udaipur",
    durationSec: 41,
    outcome: "Meeting booked",
    summary: "Owner asked for a demo of room status + OTA sync. Booked a 20‑min call for Thursday.",
    audioSrc: "/demos/hotel-ease.mp3",
    wave: [0.2, 0.35, 0.55, 0.4, 0.7, 0.45, 0.3, 0.65, 0.8, 0.5, 0.35, 0.55, 0.9, 0.6, 0.4, 0.25, 0.5, 0.75, 0.55, 0.35, 0.6, 0.45, 0.7, 0.5, 0.3, 0.55, 0.4, 0.65, 0.5, 0.35, 0.25, 0.45, 0.7, 0.55, 0.4, 0.6],
    turns: [
      { role: "ai", at: 0, text: "Hi Ankit, this is Priya from HotelEase — we help 20–80 room hotels keep bookings and room status in one place. Do you have a minute?" },
      { role: "lead", at: 9, text: "Yes, tell me quickly — we still use Excel for rooms." },
      { role: "ai", at: 15, text: "Got it. Hotels like yours usually lose time updating OTAs by hand. We sync booking.com and make.com status live. Would a short demo this week help?" },
      { role: "lead", at: 28, text: "Interesting. Thursday afternoon works — send me WhatsApp details." },
      { role: "ai", at: 34, text: "Perfect — I’ve noted Thursday 3pm and I’ll WhatsApp the link now. Thanks Ankit!" },
    ],
  },
  {
    id: "dental-care",
    company: "SmileCraft Dental",
    person: "Dr. Neha Shah",
    industry: "Healthcare",
    city: "Ahmedabad",
    durationSec: 39,
    outcome: "High intent",
    summary: "Asked about WhatsApp appointment reminders and pricing. Wants a trial on two chairs first.",
    audioSrc: "/demos/dental-care.mp3",
    wave: [0.3, 0.5, 0.4, 0.65, 0.55, 0.35, 0.7, 0.45, 0.55, 0.8, 0.4, 0.3, 0.6, 0.75, 0.5, 0.35, 0.45, 0.65, 0.55, 0.4, 0.7, 0.5, 0.35, 0.55, 0.45, 0.3, 0.6, 0.5, 0.4, 0.55, 0.7, 0.45, 0.35, 0.5, 0.6, 0.4],
    turns: [
      { role: "ai", at: 0, text: "Namaste Doctor, I’m calling from CareDesk — we send WhatsApp reminders so patients show up. Is this a good time?" },
      { role: "lead", at: 8, text: "Hmm, we do have no-shows. How does it work?" },
      { role: "ai", at: 14, text: "You share tomorrow’s list; we message patients in Gujarati or English and flag confirmations. Clinics cut no-shows about 30%." },
      { role: "lead", at: 26, text: "Okay, I’m interested — can we trial on two chairs? Send pricing on WhatsApp." },
      { role: "ai", at: 33, text: "Absolutely — I’ll send the trial pack and pricing now. Thank you, Doctor." },
    ],
  },
  {
    id: "school-erp",
    company: "Greenfield Public School",
    person: "Suresh Iyer",
    industry: "Education",
    city: "Coimbatore",
    durationSec: 49,
    outcome: "Callback + interested",
    summary: "Principal wants fee reminders + parent WhatsApp. Asked for a callback with the trustee on Monday.",
    audioSrc: "/demos/school-erp.mp3",
    wave: [0.25, 0.4, 0.55, 0.7, 0.45, 0.35, 0.6, 0.8, 0.5, 0.4, 0.55, 0.35, 0.65, 0.75, 0.5, 0.3, 0.45, 0.6, 0.85, 0.55, 0.4, 0.5, 0.35, 0.7, 0.55, 0.4, 0.3, 0.5, 0.65, 0.45, 0.55, 0.7, 0.4, 0.35, 0.5, 0.6],
    turns: [
      { role: "ai", at: 0, text: "Good morning Sir, this is Kavya from SchoolDesk. We help schools collect fees and message parents on WhatsApp. Am I speaking with the principal?" },
      { role: "lead", at: 10, text: "Yes. We already have an ERP — why change?" },
      { role: "ai", at: 16, text: "You don’t have to replace it. We sit on top for fee dues and daily parent updates. Many CBSE schools keep their ERP and add us for WhatsApp." },
      { role: "lead", at: 30, text: "That sounds useful. Can you call Monday with our trustee on the line?" },
      { role: "ai", at: 37, text: "Of course — Monday 11am with you and the trustee. I’ll send a calendar note on WhatsApp." },
      { role: "lead", at: 44, text: "Good. We’re interested if the trustee agrees." },
    ],
  },
];

function fmt(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function DemoPlayer({
  demo,
  active,
  onActivate,
  index,
}: {
  demo: CallDemo;
  active: boolean;
  onActivate: () => void;
  index: number;
}) {
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  const [duration, setDuration] = useState(demo.durationSec);
  const [entered, setEntered] = useState(false);
  const [tick, setTick] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const id = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    const audio = new Audio(demo.audioSrc);
    audio.preload = "metadata";
    audioRef.current = audio;

    const onTime = () => setT(audio.currentTime);
    const onMeta = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) setDuration(audio.duration);
    };
    const onEnded = () => {
      setPlaying(false);
      setT(0);
    };
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);

    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("loadedmetadata", onMeta);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);

    return () => {
      audio.pause();
      audio.removeEventListener("timeupdate", onTime);
      audio.removeEventListener("loadedmetadata", onMeta);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
      audioRef.current = null;
    };
  }, [demo.audioSrc]);

  useEffect(() => {
    if (!active && playing) {
      audioRef.current?.pause();
    }
  }, [active, playing]);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => setTick((n) => n + 1), 90);
    return () => clearInterval(id);
  }, [playing]);

  async function toggle() {
    onActivate();
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      return;
    }
    try {
      if (audio.ended || audio.currentTime >= duration - 0.05) audio.currentTime = 0;
      await audio.play();
    } catch {
      /* autoplay / gesture quirks */
    }
  }

  const progress = duration > 0 ? Math.min(1, t / duration) : 0;
  const liveTurn = [...demo.turns].reverse().find((x) => x.at <= t) ?? demo.turns[0];
  const bars = useMemo(() => demo.wave, [demo.wave]);

  return (
    <div
      style={{
        borderRadius: 22,
        background: "#fff",
        border: active ? `1.5px solid ${BRAND}` : "1px solid rgba(18,32,22,0.07)",
        boxShadow: active
          ? "0 22px 48px -28px rgba(31,122,58,0.5), 0 0 0 4px rgba(31,122,58,0.08)"
          : "0 14px 32px -26px rgba(18,32,22,0.28)",
        padding: "20px 20px 18px",
        display: "flex",
        flexDirection: "column",
        gap: 14,
        height: "100%",
        position: "relative",
        overflow: "hidden",
        opacity: entered ? 1 : 0,
        transform: entered ? "translateY(0) scale(1)" : "translateY(28px) scale(0.97)",
        transition:
          "opacity 0.55s cubic-bezier(.22,1,.36,1), transform 0.55s cubic-bezier(.22,1,.36,1), box-shadow 0.35s ease, border-color 0.35s ease",
        transitionDelay: `${index * 90}ms`,
      }}
      onMouseEnter={(e) => {
        if (!active) e.currentTarget.style.transform = "translateY(-4px)";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.transform = entered ? "translateY(0)" : "translateY(28px)";
      }}
    >
      {playing && (
        <span
          aria-hidden
          style={{
            position: "absolute",
            inset: 0,
            background:
              "radial-gradient(120% 80% at 0% 0%, rgba(31,122,58,0.07), transparent 55%)",
            pointerEvents: "none",
            animation: "demoGlow 2.4s ease-in-out infinite",
          }}
        />
      )}

      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-start", position: "relative" }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6, flexWrap: "wrap" }}>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                fontSize: 11,
                fontWeight: 700,
                color: "#b45309",
                background: "rgba(245,166,35,0.14)",
                borderRadius: 999,
                padding: "3px 9px",
                animation: playing ? "demoBadgePulse 1.6s ease-in-out infinite" : undefined,
              }}
            >
              <IconFlame size={12} /> {demo.outcome}
            </span>
            <span style={{ fontSize: 11.5, color: "#6b7280" }}>
              {demo.industry} · {demo.city}
            </span>
          </div>
          <p style={{ margin: 0, fontFamily: "var(--font-display)", fontSize: 17, fontWeight: 700, letterSpacing: "-0.02em", color: INK }}>
            {demo.company}
          </p>
          <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "#6b7280" }}>{demo.person}</p>
        </div>
        <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "#6b7280", whiteSpace: "nowrap" }}>{fmt(duration)}</span>
      </div>

      <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: "#4b5563", position: "relative" }}>{demo.summary}</p>

      <div style={{ display: "flex", alignItems: "center", gap: 10, position: "relative" }}>
        <button
          type="button"
          onClick={toggle}
          aria-label={playing ? "Pause demo" : "Play demo"}
          style={{
            width: 44,
            height: 44,
            borderRadius: 14,
            border: "none",
            cursor: "pointer",
            background: BRAND,
            color: "#fff",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            boxShadow: playing ? "0 0 0 6px rgba(31,122,58,0.18)" : "0 8px 18px -10px rgba(31,122,58,0.65)",
            transform: playing ? "scale(1.04)" : "scale(1)",
            transition: "box-shadow 0.25s ease, transform 0.25s ease",
            animation: playing ? "demoPlayPulse 1.8s ease-in-out infinite" : undefined,
          }}
        >
          {playing ? <IconPlayerPauseFilled size={17} /> : <IconPlayerPlayFilled size={17} />}
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 2.5, height: 40 }}>
            {bars.map((h, i) => {
              const filled = i / bars.length <= progress;
              const liveBoost = playing ? 0.55 + 0.45 * Math.abs(Math.sin((tick + i * 1.7) * 0.55)) : 1;
              const heightPct = Math.max(16, Math.min(100, h * 100 * (filled && playing ? liveBoost : 1)));
              return (
                <span
                  key={i}
                  style={{
                    flex: 1,
                    height: `${heightPct}%`,
                    borderRadius: 3,
                    background: filled ? BRAND : "rgba(31,122,58,0.16)",
                    transition: playing ? "height 0.09s linear, background 0.12s" : "background 0.2s, height 0.35s ease",
                    opacity: filled ? 1 : 0.85,
                  }}
                />
              );
            })}
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 5, fontSize: 11, fontFamily: "var(--font-mono)", color: "#9ca3af" }}>
            <span>{fmt(t)}</span>
            <span>{fmt(duration)}</span>
          </div>
        </div>
      </div>

      <div
        key={`${demo.id}-${liveTurn.at}-${liveTurn.role}`}
        style={{
          borderRadius: 14,
          background: liveTurn.role === "ai" ? "#f0f7ef" : "#f7f5f0",
          padding: "12px 14px",
          minHeight: 78,
          position: "relative",
          animation: "demoTranscriptIn 0.38s cubic-bezier(.22,1,.36,1)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
          <IconPhone size={12} style={{ color: liveTurn.role === "ai" ? BRAND : "#b45309" }} />
          <span
            style={{
              fontSize: 10.5,
              fontWeight: 700,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              color: liveTurn.role === "ai" ? BRAND : "#b45309",
            }}
          >
            {liveTurn.role === "ai" ? "AI agent" : "Lead"}
          </span>
          {playing && (
            <span style={{ display: "inline-flex", gap: 3, marginLeft: 4 }}>
              {[0, 1, 2].map((n) => (
                <span
                  key={n}
                  style={{
                    width: 3,
                    height: 10,
                    borderRadius: 2,
                    background: liveTurn.role === "ai" ? BRAND : "#b45309",
                    animation: `demoEq 0.7s ease-in-out ${n * 0.12}s infinite`,
                  }}
                />
              ))}
            </span>
          )}
        </div>
        <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: INK }}>“{liveTurn.text}”</p>
      </div>
    </div>
  );
}

export default function CallDemoCards() {
  const [activeId, setActiveId] = useState(CALL_DEMOS[0].id);

  return (
    <>
      <style>{`
        @keyframes demoGlow {
          0%, 100% { opacity: 0.55; }
          50% { opacity: 1; }
        }
        @keyframes demoPlayPulse {
          0%, 100% { box-shadow: 0 0 0 6px rgba(31,122,58,0.16); }
          50% { box-shadow: 0 0 0 12px rgba(31,122,58,0.08); }
        }
        @keyframes demoBadgePulse {
          0%, 100% { transform: scale(1); }
          50% { transform: scale(1.04); }
        }
        @keyframes demoTranscriptIn {
          from { opacity: 0; transform: translateY(8px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes demoEq {
          0%, 100% { transform: scaleY(0.45); opacity: 0.55; }
          50% { transform: scaleY(1); opacity: 1; }
        }
      `}</style>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
          gap: 18,
        }}
      >
        {CALL_DEMOS.map((demo, i) => (
          <DemoPlayer
            key={demo.id}
            demo={demo}
            index={i}
            active={activeId === demo.id}
            onActivate={() => setActiveId(demo.id)}
          />
        ))}
      </div>
    </>
  );
}
