"use client";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  IconBrain,
  IconBrandWhatsapp,
  IconPhone,
  IconMail,
  IconMessage,
  IconChartBar,
  IconCalendar,
  IconRobot,
  IconArrowRight,
  IconUsers,
  IconListCheck,
  IconLayoutKanban,
  IconCheck,
  IconMenu2,
  IconX,
} from "@tabler/icons-react";
import ThemeToggle from "@/components/ui/ThemeToggle";
import Button from "@/components/ui/Button";
import SalesOsLogo from "@/components/ui/SalesOsLogo";
import RubberField from "@/components/ui/RubberField";
import CallDemoCards from "@/components/landing/CallDemoCards";

const BRAND = "#1f7a3a";
const BRAND_DEEP = "#176530";
const BRAND_SOFT = "#2f9b4a";
const CREAM = "#e8efe9";
const YELLOW = "#f5d547";
const INK = "#122016";

const FEATURES = [
  {
    Icon: IconBrain,
    title: "AI-powered outreach",
    desc: "Claude, GPT-4o, or Gemini drafts personalized messages and adapts tone per lead.",
  },
  {
    Icon: IconListCheck,
    title: "Smart sequences",
    desc: "Multi-step cadences across channels with timing rules and auto-stop on reply.",
  },
  {
    Icon: IconBrandWhatsapp,
    title: "WhatsApp outreach",
    desc: "Send at scale via Twilio or 360dialog. Replies land in your unified inbox.",
  },
  {
    Icon: IconPhone,
    title: "Voice calls",
    desc: "AI places and transcribes calls with Vapi or Bland.ai. Every call is summarized.",
  },
  {
    Icon: IconLayoutKanban,
    title: "Built-in CRM",
    desc: "Track every lead from first touch to closed deal. Statuses update as the agent works.",
  },
  {
    Icon: IconRobot,
    title: "Lead scraping",
    desc: "Import from LinkedIn, Google Maps, or websites via Apify. No manual CSV work.",
  },
  {
    Icon: IconChartBar,
    title: "Activity analytics",
    desc: "See messages sent, calls made, and replies received. Know what converts.",
  },
  {
    Icon: IconCalendar,
    title: "Auto scheduling",
    desc: "Cron triggers run outreach in the right window for each timezone.",
  },
  {
    Icon: IconUsers,
    title: "Multi-agent setup",
    desc: "Separate agents for campaigns, regions, or products. Each with its own config.",
  },
];

const STEPS = [
  {
    n: "01",
    title: "Configure your agent",
    desc: "Choose a model, connect Email, WhatsApp, and Voice, and describe your offer.",
  },
  {
    n: "02",
    title: "Define the sequence",
    desc: "Day 1 email, day 2 WhatsApp, day 4 call. Set timing, tone, and stop rules.",
  },
  {
    n: "03",
    title: "Import leads and launch",
    desc: "Paste a list, scrape LinkedIn or Maps, or sync your CRM. The agent runs the rest.",
  },
];

const CHANNELS = [
  { Icon: IconMail, label: "Email" },
  { Icon: IconBrandWhatsapp, label: "WhatsApp" },
  { Icon: IconPhone, label: "Voice" },
  { Icon: IconMessage, label: "SMS soon" },
];

const STATS = [
  { value: "3+", label: "live channels" },
  { value: "10×", label: "faster outreach" },
  { value: "24/7", label: "always working" },
  { value: "0", label: "missed follow-ups" },
];

const PIPELINE_BARS = [
  { label: "Prospects", short: "Leads", h: 72 },
  { label: "Email", short: "Email", h: 108 },
  { label: "WhatsApp", short: "WA", h: 144 },
  { label: "Voice", short: "Voice", h: 180 },
  { label: "Meetings", short: "Meet", h: 216 },
];

const NAV_LINKS = ["Features", "Channels", "Demos", "How it works"];
const BALL_SIZE = 54;
const HIT_RADIUS = 110;
const MAX_PUSH = 96;

function revealProps(index: number): {
  "data-reveal": string;
  style: CSSProperties;
} {
  return {
    "data-reveal": "",
    style: { "--reveal-index": index } as CSSProperties,
  };
}

/** Bars stage + purple ball: jumps on a loop, and bumps away when the cursor hits it. */
function PipelineBallPlayground({ children }: { children: ReactNode }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const orbRef = useRef<HTMLDivElement>(null);
  const pushRef = useRef({ x: 0, y: 0, vx: 0, vy: 0 });
  const mouseRef = useRef<{ x: number; y: number } | null>(null);
  const wasHittingRef = useRef(false);
  const [ripples, setRipples] = useState<{ id: number; x: number; y: number }[]>([]);
  const rippleId = useRef(0);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const track = trackRef.current;
      const orb = orbRef.current;
      if (!track || !orb) {
        raf = requestAnimationFrame(tick);
        return;
      }

      // Live ball center (follows the CSS jump).
      const rect = track.getBoundingClientRect();
      const cx = rect.left + rect.width / 2 + pushRef.current.x;
      const cy = rect.top + rect.height / 2 + pushRef.current.y;
      const mouse = mouseRef.current;
      const p = pushRef.current;

      let ax = 0;
      let ay = 0;
      let hitting = false;

      if (mouse) {
        const dx = mouse.x - cx;
        const dy = mouse.y - cy;
        const dist = Math.hypot(dx, dy) || 0.0001;
        if (dist < HIT_RADIUS) {
          hitting = true;
          // Hard bounce away on cursor collision.
          const force = ((HIT_RADIUS - dist) / HIT_RADIUS) * 7.8;
          ax -= (dx / dist) * force;
          ay -= (dy / dist) * force;
        }
      }

      // Spring back onto the jump path when the cursor leaves.
      ax += -p.x * 0.09;
      ay += -p.y * 0.09;
      p.vx = (p.vx + ax) * 0.86;
      p.vy = (p.vy + ay) * 0.86;
      p.x = Math.max(-MAX_PUSH, Math.min(MAX_PUSH, p.x + p.vx));
      p.y = Math.max(-MAX_PUSH, Math.min(MAX_PUSH, p.y + p.vy));

      const speed = Math.hypot(p.vx, p.vy);
      const squash = Math.min(0.38, speed * 0.028);
      orb.style.transform = `translate(${p.x.toFixed(2)}px, ${p.y.toFixed(2)}px) scale(${(1 + squash).toFixed(3)}, ${(1 - squash).toFixed(3)})`;
      orb.style.boxShadow = hitting
        ? "0 22px 48px rgba(0,0,0,0.3), 0 0 42px rgba(167,139,250,1), inset 0 -6px 12px rgba(0,0,0,0.2)"
        : "0 18px 40px rgba(0,0,0,0.25), inset 0 -6px 12px rgba(0,0,0,0.2)";

      if (hitting && !wasHittingRef.current) {
        const id = ++rippleId.current;
        const stageBox = stageRef.current?.getBoundingClientRect();
        const localX = cx - (stageBox?.left ?? 0);
        const localY = cy - (stageBox?.top ?? 0);
        setRipples((prev) => [...prev.slice(-3), { id, x: localX, y: localY }]);
        window.setTimeout(() => {
          setRipples((prev) => prev.filter((r) => r.id !== id));
        }, 820);
      }
      wasHittingRef.current = hitting;

      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div
      ref={stageRef}
      onMouseMove={(e) => {
        mouseRef.current = { x: e.clientX, y: e.clientY };
      }}
      onMouseLeave={() => {
        mouseRef.current = null;
      }}
      data-rubber-skip=""
      className="salesos-pipeline"
      style={{
        position: "relative",
        display: "flex",
        alignItems: "flex-end",
        gap: "clamp(6px, 1.8vw, 18px)",
        width: "100%",
        maxWidth: 520,
        perspective: 900,
      }}
    >
      {/* Jump track: CSS moves left/bottom; inner orb handles collision push */}
      <div
        ref={trackRef}
        aria-hidden
        className="salesos-pipeline-ball-track"
        style={{
          position: "absolute",
          width: BALL_SIZE,
          height: BALL_SIZE,
          marginLeft: -BALL_SIZE / 2,
          animation: "salesosBallJump 7s cubic-bezier(0.45, 0.05, 0.55, 0.95) infinite",
          zIndex: 3,
          pointerEvents: "none",
          willChange: "left, bottom",
        }}
      >
        <div
          ref={orbRef}
          className="salesos-pipeline-ball"
          style={{
            width: "100%",
            height: "100%",
            borderRadius: "50%",
            background:
              "radial-gradient(circle at 30% 28%, #f8c4c8, #7c3aed 55%, #4c1d95)",
            boxShadow:
              "0 18px 40px rgba(0,0,0,0.25), inset 0 -6px 12px rgba(0,0,0,0.2)",
            willChange: "transform",
          }}
        />
      </div>

      {ripples.map((r) => (
        <span
          key={r.id}
          aria-hidden
          style={{
            position: "absolute",
            left: r.x,
            top: r.y,
            width: BALL_SIZE,
            height: BALL_SIZE,
            marginLeft: -BALL_SIZE / 2,
            marginTop: -BALL_SIZE / 2,
            borderRadius: "50%",
            border: "2.5px solid rgba(196,181,253,0.95)",
            boxShadow: "0 0 28px rgba(167,139,250,0.75)",
            animation: "salesosBallRipple 0.82s ease-out forwards",
            pointerEvents: "none",
            zIndex: 4,
          }}
        />
      ))}

      {children}
    </div>
  );
}

export default function Landing({
  onAuth: _onAuth,
}: {
  onAuth: (name: string, email: string) => void;
}) {
  const router = useRouter();
  const [scrolled, setScrolled] = useState(false);
  const [progress, setProgress] = useState(0);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [heroVisible, setHeroVisible] = useState(false);

  const openSignup = () => router.push("/request-access?step=1");
  const openLogin = () => router.push("/login");

  useEffect(() => {
    const t = setTimeout(() => setHeroVisible(true), 40);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [mobileOpen]);

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      setScrolled(y > 20);
      const doc = document.documentElement;
      const max = doc.scrollHeight - doc.clientHeight;
      setProgress(max > 0 ? Math.min(1, y / max) : 0);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const els = document.querySelectorAll<HTMLElement>("[data-reveal]");
    if (!els.length) return;
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -32px 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  const closeMobile = () => setMobileOpen(false);

  return (
    <div
      style={{
        fontFamily: "var(--font-display), var(--font-sans)",
        background: "#f4f7f2",
        color: INK,
        overflowX: "hidden",
      }}
    >
      <RubberField />
      <div
        aria-hidden
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          zIndex: 60,
          height: 2,
          width: `${progress * 100}%`,
          background: YELLOW,
          transition: "width 100ms linear",
        }}
      />

      {/* ── Red theme hero shell ── */}
      <div
        style={{
          background: `linear-gradient(165deg, ${BRAND_SOFT} 0%, ${BRAND} 42%, ${BRAND_DEEP} 100%)`,
          color: "#fff",
          borderBottomLeftRadius: 36,
          borderBottomRightRadius: 36,
          overflow: "hidden",
          position: "relative",
        }}
      >
        <div
          aria-hidden
          style={{
            position: "absolute",
            inset: 0,
            background:
              "radial-gradient(ellipse 60% 50% at 85% 70%, rgba(255,255,255,0.12), transparent 55%)",
            pointerEvents: "none",
          }}
        />

        <nav
          style={{
            position: "sticky",
            top: 0,
            zIndex: 40,
            height: 72,
            background: scrolled ? "rgba(23,101,48,0.92)" : "transparent",
            backdropFilter: scrolled ? "blur(12px)" : "none",
            transition: "background 200ms ease",
          }}
        >
          <div
            style={{
              maxWidth: 1180,
              margin: "0 auto",
              padding: "0 16px",
              height: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
            className="salesos-nav-inner"
          >
            <SalesOsLogo onDark height={28} />

            <div className="hidden md:flex" style={{ alignItems: "center", gap: 28 }}>
              {NAV_LINKS.map((l) => (
                <a
                  key={l}
                  href={`#${l.toLowerCase().replace(/ /g, "-")}`}
                  style={{
                    fontSize: 14,
                    fontWeight: 500,
                    color: "rgba(255,255,255,0.88)",
                    textDecoration: "none",
                  }}
                >
                  {l}
                </a>
              ))}
            </div>

            <div className="hidden md:flex" style={{ alignItems: "center", gap: 10 }}>
              <ThemeToggle />
              <button
                onClick={openLogin}
                style={{
                  background: "transparent",
                  border: "none",
                  color: "#fff",
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: "pointer",
                  padding: "8px 12px",
                }}
              >
                Log in
              </button>
              <button
                onClick={openSignup}
                style={{
                  background: YELLOW,
                  color: INK,
                  border: "none",
                  borderRadius: 999,
                  padding: "10px 18px",
                  fontSize: 13.5,
                  fontWeight: 700,
                  cursor: "pointer",
                  fontFamily: "var(--font-display)",
                }}
              >
                Get started
              </button>
            </div>

            <div className="flex md:hidden" style={{ alignItems: "center", gap: 6 }}>
              <ThemeToggle />
              <Button
                variant="ghost"
                size="icon-md"
                aria-label={mobileOpen ? "Close menu" : "Open menu"}
                aria-expanded={mobileOpen}
                onClick={() => setMobileOpen((v) => !v)}
                style={{ color: "#fff" }}
              >
                {mobileOpen ? <IconX size={19} /> : <IconMenu2 size={19} />}
              </Button>
            </div>
          </div>
        </nav>

        {/* Mobile nav — slide-in sidebar (not a full-width dropdown) */}
        <div
          className="md:hidden"
          aria-hidden={!mobileOpen}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 80,
            pointerEvents: mobileOpen ? "auto" : "none",
          }}
        >
          <button
            type="button"
            aria-label="Close menu"
            onClick={closeMobile}
            style={{
              position: "absolute",
              inset: 0,
              border: "none",
              background: mobileOpen ? "rgba(18,32,22,0.45)" : "transparent",
              backdropFilter: mobileOpen ? "blur(2px)" : undefined,
              transition: "background 220ms ease",
              cursor: "pointer",
            }}
          />
          <aside
            data-open={mobileOpen ? "drawer-left" : undefined}
            role="dialog"
            aria-modal="true"
            aria-label="Navigation"
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              bottom: 0,
              width: "min(300px, 86vw)",
              background: BRAND_DEEP,
              borderRight: "1px solid rgba(255,255,255,0.1)",
              boxShadow: mobileOpen ? "var(--shadow-xl)" : "none",
              display: "flex",
              flexDirection: "column",
              transform: mobileOpen ? "translateX(0)" : "translateX(-105%)",
              transition: "transform 280ms cubic-bezier(0.16, 1, 0.3, 1)",
              padding: "14px 16px 20px",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 18,
                paddingBottom: 12,
                borderBottom: "1px solid rgba(255,255,255,0.12)",
              }}
            >
              <SalesOsLogo onDark height={26} />
              <Button
                variant="ghost"
                size="icon-md"
                aria-label="Close menu"
                onClick={closeMobile}
                style={{ color: "#fff" }}
              >
                <IconX size={18} />
              </Button>
            </div>

            <nav style={{ display: "flex", flexDirection: "column", gap: 4, flex: 1 }}>
              {NAV_LINKS.map((l) => (
                <a
                  key={l}
                  href={`#${l.toLowerCase().replace(/ /g, "-")}`}
                  onClick={closeMobile}
                  style={{
                    fontSize: 15,
                    fontWeight: 600,
                    color: "#fff",
                    textDecoration: "none",
                    padding: "11px 12px",
                    borderRadius: 12,
                  }}
                >
                  {l}
                </a>
              ))}
            </nav>

            <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 12 }}>
              <button
                onClick={() => {
                  closeMobile();
                  openLogin();
                }}
                style={{
                  width: "100%",
                  background: "rgba(255,255,255,0.12)",
                  color: "#fff",
                  border: "1px solid rgba(255,255,255,0.16)",
                  borderRadius: 999,
                  padding: "12px 16px",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                Log in
              </button>
              <button
                onClick={() => {
                  closeMobile();
                  openSignup();
                }}
                style={{
                  width: "100%",
                  background: YELLOW,
                  color: INK,
                  border: "none",
                  borderRadius: 999,
                  padding: "12px 16px",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                Get started
              </button>
            </div>
          </aside>
        </div>

        <section
          className="salesos-hero-section"
          style={{
            position: "relative",
            padding: "28px 24px 36px",
            maxWidth: 1180,
            margin: "0 auto",
            minHeight: "auto",
            display: "grid",
            alignItems: "center",
            gap: 16,
          }}
        >
          <style>{`
            @media (min-width: 900px) {
              .salesos-hero-grid {
                grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.05fr) !important;
                align-items: center !important;
                padding-bottom: 8px !important;
              }
            }
            @keyframes salesosRise {
              from { transform: translateY(28px) scaleY(0.85); opacity: 0; }
              to { transform: translateY(0) scaleY(1); opacity: 1; }
            }
            /* Purple ball hops Prospects → Email → WhatsApp → Voice → Meetings, then back.
               Transform is reserved for mouse-collision push on the inner orb. */
            @keyframes salesosBallJump {
              0%, 6%   { left: 10%; bottom: 72px; }
              10%      { left: 20%; bottom: 168px; }
              16%, 22% { left: 30%; bottom: 108px; }
              26%      { left: 40%; bottom: 204px; }
              32%, 38% { left: 50%; bottom: 144px; }
              42%      { left: 60%; bottom: 240px; }
              48%, 54% { left: 70%; bottom: 180px; }
              58%      { left: 80%; bottom: 276px; }
              64%, 72% { left: 90%; bottom: 216px; }
              82%      { left: 50%; bottom: 300px; }
              92%, 100%{ left: 10%; bottom: 72px; }
            }
            @keyframes salesosBallJumpMobile {
              0%, 6%   { left: 10%; bottom: 42px; }
              10%      { left: 20%; bottom: 96px; }
              16%, 22% { left: 30%; bottom: 62px; }
              26%      { left: 40%; bottom: 118px; }
              32%, 38% { left: 50%; bottom: 82px; }
              42%      { left: 60%; bottom: 138px; }
              48%, 54% { left: 70%; bottom: 102px; }
              58%      { left: 80%; bottom: 156px; }
              64%, 72% { left: 90%; bottom: 122px; }
              82%      { left: 50%; bottom: 168px; }
              92%, 100%{ left: 10%; bottom: 42px; }
            }
            @keyframes salesosBallRipple {
              0%   { transform: translate(-50%, -50%) scale(0.35); opacity: 0.95; }
              100% { transform: translate(-50%, -50%) scale(3.6); opacity: 0; }
            }
            .salesos-pipe-label-full { display: none; }
            .salesos-pipe-label-short { display: inline; }
            .salesos-pipe-col { flex-direction: column-reverse !important; gap: 8px !important; min-width: 0; }
            .salesos-pipe-bar { height: calc(var(--bar-h) * 0.58) !important; border: none !important; }
            .salesos-pipe-label {
              font-size: 10px !important;
              padding: 5px 6px !important;
              max-width: 100%;
              overflow: hidden;
              text-overflow: ellipsis;
            }
            .salesos-pipeline-ball-track {
              width: 36px !important;
              height: 36px !important;
              margin-left: -18px !important;
              animation-name: salesosBallJumpMobile !important;
            }
            .salesos-hero-viz {
              min-height: 220px !important;
              padding: 12px 0 0 !important;
              overflow: hidden !important;
            }
            .salesos-hero-copy h1 {
              font-size: clamp(30px, 8.2vw, 40px) !important;
              margin-bottom: 14px !important;
            }
            .salesos-hero-copy p.salesos-hero-lead {
              font-size: 15px !important;
              margin-bottom: 20px !important;
            }
            .salesos-hero-stats > div {
              border: none !important;
              padding: 14px 10px !important;
            }
            .salesos-hero-section {
              padding: 20px 16px 28px !important;
            }
            .salesos-nav-inner {
              padding: 0 16px !important;
            }
            @media (min-width: 640px) {
              .salesos-hero-section {
                padding: 28px 24px 36px !important;
              }
              .salesos-nav-inner {
                padding: 0 24px !important;
              }
              .salesos-pipe-label-full { display: inline; }
              .salesos-pipe-label-short { display: none; }
              .salesos-pipe-col { flex-direction: column !important; gap: 12px !important; }
              .salesos-pipe-bar { height: var(--bar-h) !important; }
              .salesos-pipe-label {
                font-size: 11px !important;
                padding: 8px 10px !important;
              }
              .salesos-pipeline-ball-track {
                width: ${BALL_SIZE}px !important;
                height: ${BALL_SIZE}px !important;
                margin-left: -${BALL_SIZE / 2}px !important;
                animation-name: salesosBallJump !important;
              }
              .salesos-hero-viz {
                min-height: 320px !important;
                padding: 40px 8px 0 !important;
                overflow: visible !important;
              }
            }
          `}</style>

          <div
            className="salesos-hero-grid"
            style={{
              display: "grid",
              gridTemplateColumns: "minmax(0, 1fr)",
              gap: 28,
              width: "100%",
              paddingBottom: 8,
            }}
          >
            <div
              className="salesos-hero-copy"
              style={{
                maxWidth: 520,
                paddingBottom: 0,
                opacity: heroVisible ? 1 : 0,
                transform: heroVisible ? "translateY(0)" : "translateY(16px)",
                transition: "opacity 0.65s ease, transform 0.65s ease",
              }}
            >
              <p
                style={{
                  fontSize: 13,
                  fontWeight: 700,
                  letterSpacing: "0.14em",
                  textTransform: "uppercase",
                  color: "rgba(255,255,255,0.72)",
                  marginBottom: 18,
                }}
              >
                SalesOS
              </p>
              <h1
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: "clamp(36px, 5.4vw, 58px)",
                  fontWeight: 800,
                  letterSpacing: "-0.045em",
                  lineHeight: 1.05,
                  margin: "0 0 22px",
                  color: "#fff",
                }}
              >
                Smart steps toward closed pipeline
              </h1>
              <p
                className="salesos-hero-lead"
                style={{
                  fontSize: 17,
                  lineHeight: 1.65,
                  color: "rgba(255,255,255,0.82)",
                  margin: "0 0 28px",
                  maxWidth: 440,
                }}
              >
                Personalized Email, WhatsApp, and Voice sequences on schedule,
                around the clock. Your team focuses on replies, not chasing.
              </p>
              <button
                onClick={openSignup}
                style={{
                  background: YELLOW,
                  color: INK,
                  border: "none",
                  borderRadius: 999,
                  padding: "14px 26px",
                  fontSize: 15,
                  fontWeight: 700,
                  fontFamily: "var(--font-display)",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  boxShadow: "0 10px 30px rgba(0,0,0,0.18)",
                }}
              >
                Get started now
                <IconArrowRight size={16} />
              </button>
              <p
                style={{
                  marginTop: 14,
                  fontSize: 13,
                  color: "rgba(255,255,255,0.65)",
                }}
              >
                No credit card. Setup in under 5 minutes.
              </p>
            </div>

            <div
              className="salesos-hero-viz"
              style={{
                position: "relative",
                minHeight: 320,
                display: "flex",
                alignItems: "flex-end",
                justifyContent: "center",
                padding: "40px 8px 0",
                overflow: "visible",
              }}
            >
              <PipelineBallPlayground>
                {PIPELINE_BARS.map((bar, i) => (
                  <div
                    key={bar.label}
                    className="salesos-pipe-col"
                    style={{
                      flex: 1,
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: 12,
                      minWidth: 0,
                      animation: heroVisible
                        ? `salesosRise 0.7s cubic-bezier(0.16,1,0.3,1) ${120 + i * 90}ms both`
                        : undefined,
                    }}
                  >
                    <div
                      className="salesos-pipe-label"
                      style={{
                        background: "rgba(20,20,20,0.55)",
                        color: "#fff",
                        fontSize: 11,
                        fontWeight: 700,
                        padding: "8px 10px",
                        borderRadius: 10,
                        whiteSpace: "nowrap",
                        backdropFilter: "blur(8px)",
                        boxShadow: "0 8px 20px rgba(0,0,0,0.18)",
                      }}
                    >
                      <span className="salesos-pipe-label-full">{bar.label}</span>
                      <span className="salesos-pipe-label-short">{bar.short}</span>
                    </div>
                    <div
                      className="salesos-pipe-bar"
                      style={{
                        ["--bar-h" as string]: `${bar.h}px`,
                        width: "100%",
                        height: bar.h,
                        borderRadius: "14px 14px 8px 8px",
                        background:
                          "linear-gradient(180deg, rgba(255,255,255,0.38) 0%, rgba(255,230,230,0.18) 40%, rgba(0,0,0,0.12) 100%)",
                        border: "1px solid rgba(255,255,255,0.28)",
                        boxShadow:
                          "inset 0 1px 0 rgba(255,255,255,0.35), 0 16px 28px rgba(0,0,0,0.18)",
                        transform: "rotateX(8deg) skewX(-2deg)",
                        transformOrigin: "bottom",
                      }}
                    />
                  </div>
                ))}
              </PipelineBallPlayground>
            </div>
          </div>

          {/* Stats inside hero */}
          <div
            className="salesos-hero-stats grid grid-cols-2 lg:grid-cols-4"
            style={{
              width: "100%",
              gap: 12,
              marginTop: 8,
              paddingBottom: 8,
            }}
          >
            {STATS.map((s) => (
              <div
                key={s.value}
                style={{
                  textAlign: "center",
                  padding: "18px 12px",
                  borderRadius: 16,
                  background: "rgba(255,255,255,0.12)",
                  border: "none",
                  backdropFilter: "blur(8px)",
                }}
              >
                <p
                  style={{
                    fontFamily: "var(--font-display)",
                    fontSize: "clamp(24px, 3vw, 32px)",
                    fontWeight: 800,
                    letterSpacing: "-0.03em",
                    color: YELLOW,
                    margin: 0,
                  }}
                >
                  {s.value}
                </p>
                <p
                  style={{
                    margin: "6px 0 0",
                    fontSize: 13,
                    color: "rgba(255,255,255,0.78)",
                  }}
                >
                  {s.label}
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section id="channels" style={{ padding: "72px 24px" }}>
        <div style={{ maxWidth: 960, margin: "0 auto" }}>
          <p
            {...revealProps(0)}
            style={{
              ...revealProps(0).style,
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: "0.12em",
              textTransform: "uppercase",
              color: BRAND,
              marginBottom: 12,
            }}
          >
            Channels
          </p>
          <h2
            {...revealProps(0)}
            style={{
              ...revealProps(0).style,
              fontFamily: "var(--font-display)",
              fontSize: "clamp(26px, 3.4vw, 38px)",
              fontWeight: 800,
              letterSpacing: "-0.035em",
              marginBottom: 12,
              maxWidth: 520,
              color: INK,
            }}
          >
            Reach leads where they already respond
          </h2>
          <p
            {...revealProps(1)}
            style={{
              ...revealProps(1).style,
              fontSize: 15,
              color: "#6b7280",
              lineHeight: 1.7,
              maxWidth: 480,
              marginBottom: 36,
            }}
          >
            One agent. Multiple channels. One inbox when they reply.
          </p>
          <div className="grid grid-cols-2 lg:grid-cols-4" style={{ gap: 12 }}>
            {CHANNELS.map((ch, i) => (
              <div
                key={ch.label}
                {...revealProps(i)}
                style={{
                  ...revealProps(i).style,
                  padding: "24px 18px",
                  borderRadius: 18,
                  background: "#fff",
                  border: "none",
                }}
              >
                <ch.Icon size={22} style={{ color: BRAND, marginBottom: 14 }} stroke={1.6} />
                <p
                  style={{
                    margin: 0,
                    fontSize: 16,
                    fontWeight: 700,
                    fontFamily: "var(--font-display)",
                    letterSpacing: "-0.02em",
                    color: INK,
                  }}
                >
                  {ch.label}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section
        id="features"
        style={{
          padding: "80px 24px",
          background: "#fff",
        }}
      >
        <div style={{ maxWidth: 960, margin: "0 auto" }}>
          <p
            {...revealProps(0)}
            style={{
              ...revealProps(0).style,
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: "0.12em",
              textTransform: "uppercase",
              color: BRAND,
              marginBottom: 12,
            }}
          >
            Platform
          </p>
          <h2
            {...revealProps(0)}
            style={{
              ...revealProps(0).style,
              fontFamily: "var(--font-display)",
              fontSize: "clamp(26px, 3.4vw, 38px)",
              fontWeight: 800,
              letterSpacing: "-0.035em",
              marginBottom: 12,
              color: INK,
            }}
          >
            End to end outbound. One workspace.
          </h2>
          <p
            {...revealProps(1)}
            style={{
              ...revealProps(1).style,
              fontSize: 15,
              color: "#6b7280",
              maxWidth: 520,
              lineHeight: 1.7,
              marginBottom: 40,
            }}
          >
            From sourcing leads to booking meetings, without stitching five tools together.
          </p>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
              gap: 14,
            }}
          >
            {FEATURES.map((f, i) => (
              <div
                key={f.title}
                {...revealProps(i % 3)}
                style={{
                  ...revealProps(i % 3).style,
                  padding: "26px 22px",
                  borderRadius: 18,
                  background: "#f4f7f2",
                  border: "none",
                }}
              >
                <f.Icon
                  size={20}
                  stroke={1.6}
                  style={{ color: BRAND, marginBottom: 14 }}
                />
                <p
                  style={{
                    fontSize: 15,
                    fontWeight: 700,
                    fontFamily: "var(--font-display)",
                    letterSpacing: "-0.01em",
                    marginBottom: 8,
                    color: INK,
                  }}
                >
                  {f.title}
                </p>
                <p
                  style={{
                    fontSize: 13.5,
                    color: "#6b7280",
                    lineHeight: 1.65,
                    margin: 0,
                  }}
                >
                  {f.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section
        id="demos"
        style={{
          padding: "88px 24px",
          background:
            "radial-gradient(900px 420px at 12% -10%, rgba(31,122,58,0.10), transparent 60%), radial-gradient(700px 380px at 92% 110%, rgba(245,166,35,0.10), transparent 55%), #f4f7f2",
        }}
      >
        <div style={{ maxWidth: 980, margin: "0 auto" }}>
          <p
            {...revealProps(0)}
            style={{
              ...revealProps(0).style,
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: "0.12em",
              textTransform: "uppercase",
              color: BRAND,
              marginBottom: 12,
            }}
          >
            Saved calls
          </p>
          <h2
            {...revealProps(0)}
            style={{
              ...revealProps(0).style,
              fontFamily: "var(--font-display)",
              fontSize: "clamp(26px, 3.4vw, 38px)",
              fontWeight: 800,
              letterSpacing: "-0.035em",
              marginBottom: 12,
              color: INK,
            }}
          >
            Real interested leads. Saved calls.
          </h2>
          <p
            {...revealProps(1)}
            style={{
              ...revealProps(1).style,
              fontSize: 15,
              color: "#6b7280",
              maxWidth: 540,
              lineHeight: 1.7,
              marginBottom: 40,
            }}
          >
            Press play on sample AI calls where the lead showed interest — hotels, clinics, schools — the same outcomes your team can save in the inbox.
          </p>
          <div {...revealProps(1)} style={revealProps(1).style}>
            <CallDemoCards />
          </div>
        </div>
      </section>

      <section id="how-it-works" style={{ padding: "80px 24px", background: "#fff" }}>
        <div style={{ maxWidth: 960, margin: "0 auto" }}>
          <p
            {...revealProps(0)}
            style={{
              ...revealProps(0).style,
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: "0.12em",
              textTransform: "uppercase",
              color: BRAND,
              marginBottom: 12,
            }}
          >
            How it works
          </p>
          <h2
            {...revealProps(0)}
            style={{
              ...revealProps(0).style,
              fontFamily: "var(--font-display)",
              fontSize: "clamp(26px, 3.4vw, 38px)",
              fontWeight: 800,
              letterSpacing: "-0.035em",
              marginBottom: 44,
              color: INK,
            }}
          >
            Live in minutes, not months
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-3" style={{ gap: 16 }}>
            {STEPS.map((s, i) => (
              <div
                key={s.n}
                {...revealProps(i)}
                style={{
                  ...revealProps(i).style,
                  padding: 24,
                  borderRadius: 20,
                  background: "#f4f7f2",
                  border: "none",
                }}
              >
                <p
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: 12,
                    fontWeight: 600,
                    color: BRAND,
                    marginBottom: 14,
                  }}
                >
                  {s.n}
                </p>
                <h3
                  style={{
                    fontFamily: "var(--font-display)",
                    fontSize: 18,
                    fontWeight: 700,
                    letterSpacing: "-0.02em",
                    marginBottom: 10,
                    color: INK,
                  }}
                >
                  {s.title}
                </h3>
                <p
                  style={{
                    fontSize: 14,
                    color: "#6b7280",
                    lineHeight: 1.7,
                    margin: 0,
                  }}
                >
                  {s.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section style={{ padding: "40px 24px 96px" }}>
        <div
          {...revealProps(0)}
          style={{
            ...revealProps(0).style,
            maxWidth: 960,
            margin: "0 auto",
            borderRadius: 28,
            padding: "56px 28px",
            background: `linear-gradient(145deg, ${BRAND} 0%, ${BRAND_DEEP} 100%)`,
            color: "#fff",
            textAlign: "center",
            boxShadow: "0 24px 60px rgba(31,122,58,0.28)",
          }}
        >
          <h2
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "clamp(28px, 3.8vw, 42px)",
              fontWeight: 800,
              letterSpacing: "-0.035em",
              marginBottom: 12,
            }}
          >
            Put outbound on autopilot
          </h2>
          <p
            style={{
              fontSize: 16,
              color: "rgba(255,255,255,0.8)",
              lineHeight: 1.7,
              marginBottom: 28,
              maxWidth: 460,
              marginLeft: "auto",
              marginRight: "auto",
            }}
          >
            Request access, connect a channel, and launch your first sequence in minutes.
          </p>
          <button
            onClick={openSignup}
            style={{
              background: YELLOW,
              color: INK,
              border: "none",
              borderRadius: 999,
              padding: "14px 28px",
              fontSize: 15,
              fontWeight: 700,
              fontFamily: "var(--font-display)",
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            Get started now
            <IconArrowRight size={16} />
          </button>
          <div
            style={{
              display: "flex",
              justifyContent: "center",
              gap: 18,
              marginTop: 22,
              flexWrap: "wrap",
            }}
          >
            {["No credit card", "Setup in 5 min", "Cancel anytime"].map((t) => (
              <span
                key={t}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: 12.5,
                  color: "rgba(255,255,255,0.75)",
                }}
              >
                <IconCheck size={13} />
                {t}
              </span>
            ))}
          </div>
        </div>
      </section>

      <footer
        style={{
          padding: "28px 24px 40px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 12,
          maxWidth: 960,
          margin: "0 auto",
        }}
      >
        <SalesOsLogo height={24} />
        <p style={{ fontSize: 12, color: "#6b7280", margin: 0 }}>
          © {new Date().getFullYear()} SalesOS
        </p>
        <button
          onClick={openLogin}
          style={{
            fontSize: 12,
            fontWeight: 700,
            color: BRAND,
            background: "none",
            border: "none",
            cursor: "pointer",
          }}
        >
          Log in
        </button>
      </footer>
    </div>
  );
}
