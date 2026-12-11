"use client";
/* eslint-disable @next/next/no-img-element -- remote stock photos, no next/image remotePatterns set */
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { themeVars } from "@/components/landing/themeVars";
import {
  IconArrowUpRight,
  IconBuildingEstate,
  IconChevronLeft,
  IconChevronRight,
  IconPhone,
  IconPlayerPlayFilled,
  IconPlus,
  IconSchool,
  IconSolarPanel,
  IconStethoscope,
  type Icon as TablerIcon,
} from "@tabler/icons-react";

const INK = "var(--st-ink)";
const MUTED = "var(--st-muted)";

/** Light values match the original design; dark values follow the site dark palette (globals.css). */
const THEME_CSS = themeVars(".st-root", {
  light: {
    "--st-bg": "#fff",
    "--st-ink": "#111111",
    "--st-muted": "#8a8f98",
    "--st-card": "#f4f4f5",
    "--st-feat":
      "radial-gradient(circle at 18% 20%, rgba(255,214,222,0.9), transparent 45%), radial-gradient(circle at 80% 30%, rgba(207,232,255,0.9), transparent 50%), radial-gradient(circle at 55% 95%, rgba(214,245,222,0.95), transparent 55%), #f6f6f7",
    "--st-ring": "#f6f6f7",
    "--st-line": "#d9dbe0",
    "--st-off": "#c4c7cd",
    "--st-chip": "#fff",
    "--st-avatar": "#e5e7eb",
    "--st-brand": "#1f7a3a",
    "--st-brand-soft": "rgba(31,122,58,0.10)",
    "--st-brand-line": "rgba(31,122,58,0.22)",
  },
  dark: {
    "--st-bg": "#0b120e",
    "--st-ink": "#f2f7f3",
    "--st-muted": "#9aafa0",
    "--st-card": "#121a14",
    "--st-feat":
      "radial-gradient(circle at 18% 20%, rgba(244,114,182,0.22), transparent 45%), radial-gradient(circle at 80% 30%, rgba(96,165,250,0.22), transparent 50%), radial-gradient(circle at 55% 95%, rgba(61,184,90,0.26), transparent 55%), #16201a",
    "--st-ring": "#16201a",
    "--st-line": "rgba(255,255,255,0.14)",
    "--st-off": "rgba(255,255,255,0.25)",
    "--st-chip": "#1c271f",
    "--st-avatar": "#1c271f",
    "--st-brand": "#3db85a",
    "--st-brand-soft": "rgba(61,184,90,0.14)",
    "--st-brand-line": "rgba(61,184,90,0.3)",
  },
});


/** Unsplash photo, cropped to a square or a given size. */
const photo = (id: string, w: number, h = w) =>
  `https://images.unsplash.com/photo-${id}?w=${w * 2}&h=${h * 2}&fit=crop&crop=faces&auto=format&q=70`;

/**
 * Two kinds of card, and the page says which is which:
 * - "real": the lead's own words, copied from the saved call recordings (see CALL_DEMOS in CallDemoCards.tsx).
 * - "example": an illustration of a typical customer, not a review. Replace with real quotes before launch.
 */
type Story = {
  kind: "real" | "example";
  tag: string;
  quote: string;
  outcome: string;
  name: string;
  role: string;
  initials?: string;
  Icon?: TablerIcon;
};

const STORIES: Story[] = [
  {
    kind: "real",
    tag: "Real call · Software / services",
    quote: "WhatsApp, WhatsApp. Send me on WhatsApp.",
    outcome: "Asked for demo details on WhatsApp",
    name: "Deepu Bhai",
    role: "DeepuTech",
    initials: "DB",
  },
  {
    kind: "real",
    tag: "Real call · Apparel / retail",
    quote: "अभी manual confirm करते हैं। हाँ, बताओ।",
    outcome: "10 to 15 bookings a day, confirmed by hand. Stayed for the pitch",
    name: "Rajdeep Kumar",
    role: "Cloths Garments",
    initials: "RK",
  },
  {
    kind: "real",
    tag: "Real call · Local business",
    quote: "हाँ, call का 30 मिनट set कर दीजिएगा।",
    outcome: "Booked a 30-minute follow-up call",
    name: "Deepu Sharma",
    role: "SR Enterprises",
    initials: "DS",
  },
  {
    kind: "example",
    tag: "Example · Clinic, Chennai",
    quote: "Reminder calls go out the evening before. No-shows came down from about 12 a week to 4.",
    outcome: "Appointment reminders",
    name: "Clinic owner",
    role: "Chennai",
    Icon: IconStethoscope,
  },
  {
    kind: "example",
    tag: "Example · School, Coimbatore",
    quote: "Fee reminders go on WhatsApp now. Most parents reply within an hour, so the office stopped chasing on phone.",
    outcome: "Fee reminders",
    name: "School office",
    role: "Coimbatore",
    Icon: IconSchool,
  },
  {
    kind: "example",
    tag: "Example · Solar, Hyderabad",
    quote: "Every enquiry from our ads gets a call within 5 minutes. Site visits get booked the same day.",
    outcome: "Lead follow-up",
    name: "Solar installer",
    role: "Hyderabad",
    Icon: IconSolarPanel,
  },
  {
    kind: "example",
    tag: "Example · Real estate, Pune",
    quote: "The agent asks budget and location first. My team only calls back the serious buyers.",
    outcome: "Lead qualifying",
    name: "Channel partner",
    role: "Pune",
    Icon: IconBuildingEstate,
  },
];

/** Circle collage: free Unsplash photos of Indian clinics, shops and offices. x / y / size are % of the collage width, so the cluster keeps its shape at any width. */
type Bubble = {
  x: number;
  y: number;
  size: number;
  bg: string;
  img?: string;
  play?: boolean;
  plus?: boolean;
  pill?: string;
  cta?: boolean;
};

const BUBBLES: Bubble[] = [
  { x: 1.5, y: 1, size: 12, bg: "#dfe8fb", img: "1770626899426-baed57609a30" },
  { x: 1, y: 14.5, size: 10, bg: "var(--st-card)", cta: true },
  { x: 13.5, y: 6.5, size: 12, bg: "#f3e6d8", img: "1659353888906-adb3e0041693" },
  { x: 11.5, y: 18.5, size: 5.5, bg: "#eef0f3", img: "1612349317150-e413f6a5b16d" },
  { x: 17.5, y: 19.5, size: 9.5, bg: "#fbe3e6", img: "1766716946030-5869da2a0ead" },
  { x: 26.5, y: 5, size: 21, bg: "#e3e6fb", img: "1697033803887-b1a061290569", play: true, plus: true },
  { x: 46.5, y: 0, size: 13, bg: "#e8eef2", img: "1637059824899-a441006a6875" },
  { x: 47, y: 19, size: 15, bg: "#dcefe2", img: "1577962917302-cd874c4e31d2" },
  { x: 59.5, y: 6, size: 12, bg: "#f8ecd9", img: "1774437790995-9a8513532a25", pill: "Voice + WhatsApp" },
  { x: 70.5, y: 5, size: 25, bg: "#f1f1f1", img: "1739066598279-1297113f5c6a", play: true },
];

const GAP = 14;

/** Collage height as % of its width: the lowest circle ends at 34%, plus a little air. */
const COLLAGE_H = 35;

/** Phone layout: fewer, bigger circles in a taller box (lowest circle ends at 74%). */
const BUBBLES_PHONE: Bubble[] = [
  { x: 1, y: 1, size: 24, bg: "#dfe8fb", img: "1770626899426-baed57609a30" },
  { x: 4, y: 27, size: 20, bg: "var(--st-card)", cta: true },
  { x: 25, y: 3, size: 36, bg: "#e3e6fb", img: "1697033803887-b1a061290569", play: true, plus: true },
  { x: 61, y: 0, size: 21, bg: "#e8eef2", img: "1637059824899-a441006a6875" },
  { x: 81, y: 2, size: 18, bg: "#f8ecd9", img: "1774437790995-9a8513532a25" },
  { x: 57, y: 23, size: 36, bg: "#f1f1f1", img: "1739066598279-1297113f5c6a", play: true },
  { x: 27, y: 41, size: 27, bg: "#dcefe2", img: "1577962917302-cd874c4e31d2", pill: "Voice + WhatsApp" },
  { x: 3, y: 49, size: 13, bg: "#eef0f3", img: "1612349317150-e413f6a5b16d" },
  { x: 14, y: 58, size: 16, bg: "#fbe3e6", img: "1766716946030-5869da2a0ead" },
];
const COLLAGE_H_PHONE = 75;

function useViewport() {
  const [w, setW] = useState(1200);
  useEffect(() => {
    const on = () => setW(window.innerWidth);
    on();
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return w;
}

export default function StoriesSection() {
  const total = STORIES.length;
  const [active, setActive] = useState(1);
  const vw = useViewport();
  const phone = vw < 640;
  const collageH = phone ? COLLAGE_H_PHONE : COLLAGE_H;
  const cardW = phone ? 236 : 246;
  const featW = phone ? 290 : 360;

  const frameRef = useRef<HTMLDivElement>(null);
  const [frameW, setFrameW] = useState(0);
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setFrameW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The active (wide, gradient) card sits in the second slot on desktop, first slot on phone.
  const anchor = Math.max(0, phone ? active : active - 1);
  const trackW = (total - 1) * (cardW + GAP) + featW;
  const maxShift = Math.max(0, trackW - frameW);
  const shift = Math.min(anchor * (cardW + GAP), maxShift);

  const prev = () => setActive((a) => Math.max(0, a - 1));
  const next = () => setActive((a) => Math.min(total - 1, a + 1));

  // Swipe: a horizontal drag of 40px or more changes the card.
  const startX = useRef<number | null>(null);
  const onDown = (e: PointerEvent) => {
    startX.current = e.clientX;
    swiped.current = false;
  };
  const onUp = (e: PointerEvent) => {
    if (startX.current == null) return;
    const dx = e.clientX - startX.current;
    startX.current = null;
    swiped.current = Math.abs(dx) > 40;
    if (dx < -40) next();
    else if (dx > 40) prev();
  };
  // A drag ends with a click; don't let that click jump to the card under the pointer.
  const swiped = useRef(false);
  const pick = (i: number) => {
    if (swiped.current) {
      swiped.current = false;
      return;
    }
    setActive(i);
  };

  return (
    <section id="stories" className="st-root" style={{ padding: "72px 0 64px", background: "var(--st-bg)", overflow: "hidden" }}>
      <style>{THEME_CSS}</style>
      <div style={{ maxWidth: 1180, margin: "0 auto", padding: "0 20px" }}>
        {/* Testimonial carousel */}
        <div
          ref={frameRef}
          onPointerDown={onDown}
          onPointerUp={onUp}
          onPointerCancel={() => (startX.current = null)}
          style={{ overflow: "hidden", touchAction: "pan-y", userSelect: "none" }}
        >
          <div
            style={{
              display: "flex",
              gap: GAP,
              transform: `translateX(${-shift}px)`,
              transition: "transform 0.5s cubic-bezier(.22,.8,.25,1)",
            }}
          >
            {STORIES.map((s, i) => (
              <StoryCard
                key={s.name}
                s={s}
                featured={i === active}
                width={i === active ? featW : cardW}
                onClick={() => pick(i)}
              />
            ))}
          </div>
        </div>

        {/* Pager */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10, margin: "22px 0 0" }}>
          <button type="button" onClick={prev} disabled={active === 0} aria-label="Previous story" style={arrowStyle(active === 0)}>
            <IconChevronLeft size={15} stroke={1.6} />
          </button>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, width: 72 }}>
            <span style={{ fontSize: 12, fontWeight: 400, color: INK, fontVariantNumeric: "tabular-nums" }}>
              {active + 1} / {total}
            </span>
            <span style={{ position: "relative", width: "100%", height: 1, background: "var(--st-line)" }}>
              <span
                style={{
                  position: "absolute",
                  left: 0,
                  top: -0.5,
                  height: 2,
                  width: `${((active + 1) / total) * 100}%`,
                  background: INK,
                  transition: "width 0.4s ease",
                }}
              />
            </span>
          </div>
          <button type="button" onClick={next} disabled={active === total - 1} aria-label="Next story" style={arrowStyle(active === total - 1)}>
            <IconChevronRight size={15} stroke={1.6} />
          </button>
        </div>

        <p style={{ margin: "14px auto 0", maxWidth: 560, textAlign: "center", fontSize: 11.5, lineHeight: 1.5, color: MUTED }}>
          Real call cards quote leads from recordings in our voice inbox. Cards marked Example show typical use cases, not customer reviews.
        </p>

        {/* Heading */}
        <h2
          data-reveal="0"
          style={{
            textAlign: "center",
            fontFamily: "var(--font-display)",
            fontSize: "clamp(30px, 4.6vw, 52px)",
            fontWeight: 400,
            letterSpacing: "-0.04em",
            lineHeight: 1.15,
            color: INK,
            margin: "56px auto 44px",
          }}
        >
          Plus 250 sales teams
          <br />
          all over the country!
        </h2>
      </div>

      {/* Circle collage: every circle sits fully inside the box */}
      <div style={{ maxWidth: 1240, margin: "0 auto", padding: "0 12px" }}>
        <div className="stories-collage" style={{ position: "relative", aspectRatio: `100 / ${collageH}` }}>
          {(phone ? BUBBLES_PHONE : BUBBLES).map((b, i) => (
            <Circle key={i} b={b} h={collageH} />
          ))}
        </div>
      </div>

    </section>
  );
}

function StoryCard({ s, featured, width, onClick }: { s: Story; featured: boolean; width: number; onClick: () => void }) {
  const real = s.kind === "real";
  return (
    <article
      onClick={onClick}
      style={{
        flex: "0 0 auto",
        width,
        minHeight: 240,
        borderRadius: 20,
        padding: "18px 18px 16px",
        display: "flex",
        flexDirection: "column",
        cursor: "pointer",
        position: "relative",
        overflow: "hidden",
        background: featured ? "var(--st-feat)" : "var(--st-card)",
        transition: "width 0.5s cubic-bezier(.22,.8,.25,1), background 0.4s ease",
      }}
    >
      <p
        style={{
          margin: 0,
          display: "flex",
          alignItems: "center",
          gap: 5,
          fontSize: 10,
          fontWeight: 400,
          letterSpacing: "0.04em",
          textTransform: "uppercase",
          color: real ? "var(--st-brand)" : MUTED,
        }}
      >
        {real && <IconPhone size={11} stroke={2} />}
        {s.tag}
      </p>
      <p
        style={{
          margin: "16px 0 0",
          fontSize: featured ? 16 : 15,
          lineHeight: 1.45,
          fontWeight: 400,
          letterSpacing: "-0.015em",
          color: INK,
          fontFamily: "var(--font-display)",
        }}
      >
        {real ? `"${s.quote}"` : s.quote}
      </p>
      <p style={{ margin: "12px 0 0", fontSize: 11.5, lineHeight: 1.4, fontWeight: 400, color: real ? "var(--st-brand)" : MUTED }}>
        {real ? "Outcome: " : "Use case: "}
        {s.outcome}
      </p>
      <div style={{ flex: 1 }} />
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 10, marginTop: 18 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
          <Avatar s={s} />
          <div style={{ minWidth: 0 }}>
            <p style={{ margin: 0, fontSize: 12, fontWeight: 500, color: INK }}>{s.name}</p>
            <p style={{ margin: "2px 0 0", fontSize: 10.5, fontWeight: 300, color: MUTED, lineHeight: 1.35 }}>{s.role}</p>
          </div>
        </div>
        <span aria-hidden style={{ fontSize: 46, lineHeight: 0.6, fontWeight: 700, color: INK, fontFamily: "Georgia, serif", flexShrink: 0 }}>
          ”
        </span>
      </div>
    </article>
  );
}

/** Real callers get their initials; example cards get an industry icon, never a stock face. */
function Avatar({ s }: { s: Story }) {
  const base: CSSProperties = {
    width: 32,
    height: 32,
    flexShrink: 0,
    borderRadius: 999,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  };
  if (s.kind === "real") {
    return (
      <span style={{ ...base, background: "var(--st-brand-soft)", color: "var(--st-brand)", fontSize: 11, fontWeight: 600 }}>
        {s.initials}
      </span>
    );
  }
  const Icon = s.Icon ?? IconPhone;
  return (
    <span style={{ ...base, background: "var(--st-avatar)", color: MUTED }}>
      <Icon size={16} stroke={1.6} />
    </span>
  );
}

function Circle({ b, h }: { b: Bubble; h: number }) {
  const box: CSSProperties = {
    position: "absolute",
    left: `${b.x}%`,
    // y is % of width; the collage height is h% of width.
    top: `${(b.y / h) * 100}%`,
    width: `${b.size}%`,
    aspectRatio: "1",
    zIndex: b.pill ? 2 : 1,
  };
  if (b.cta) {
    return (
      <a
        href="#integrations"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("integrations")?.scrollIntoView({ behavior: "smooth" });
        }}
        style={{
          ...box,
          borderRadius: 999,
          background: "var(--st-brand-soft)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 3,
          textAlign: "center",
          lineHeight: 1.2,
          textDecoration: "none",
          color: "var(--st-brand)",
          fontSize: "clamp(10px, 0.95vw, 12px)",
          fontWeight: 600,
        }}
      >
        <span>
          View all
          <br />
          integrations
        </span>
        <IconArrowUpRight size={14} stroke={2} />
      </a>
    );
  }
  return (
    <div style={box}>
      <div style={{ width: "100%", height: "100%", borderRadius: 999, overflow: "hidden", background: b.bg }}>
        {b.img && (
          <img
            src={photo(b.img, 300)}
            alt=""
            loading="lazy"
            draggable={false}
            style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
          />
        )}
      </div>
      {b.play && (
        <span
          aria-hidden
          style={{
            position: "absolute",
            left: "50%",
            top: "50%",
            width: "clamp(28px, 2.8vw, 38px)",
            aspectRatio: "1",
            transform: "translate(-50%, -50%)",
            borderRadius: 999,
            background: "#0c0c0c",
            color: "#fff",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <IconPlayerPlayFilled size={13} />
        </span>
      )}
      {b.plus && (
        <span
          aria-hidden
          style={{
            position: "absolute",
            left: "4%",
            top: "6%",
            width: "clamp(22px, 2.2vw, 28px)",
            aspectRatio: "1",
            borderRadius: 999,
            background: "var(--st-chip)",
            color: INK,
            boxShadow: "0 2px 8px rgba(0,0,0,0.12)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <IconPlus size={12} />
        </span>
      )}
      {b.pill && (
        <span
          style={{
            position: "absolute",
            left: "88%",
            top: "52%",
            whiteSpace: "nowrap",
            padding: "3px 8px",
            borderRadius: 999,
            background: "var(--st-chip)",
            color: INK,
            fontSize: 9,
            fontWeight: 400,
            boxShadow: "0 2px 8px rgba(0,0,0,0.08)",
          }}
        >
          {b.pill}
        </span>
      )}
    </div>
  );
}

function arrowStyle(disabled: boolean): CSSProperties {
  return {
    width: 28,
    height: 28,
    border: "none",
    background: "transparent",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: disabled ? "default" : "pointer",
    color: disabled ? "var(--st-off)" : INK,
  };
}
