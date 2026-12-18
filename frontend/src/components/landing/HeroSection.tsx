"use client";
import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from "react";
import {
  IconArrowRight,
  IconBrandWhatsapp,
  IconChartBar,
  IconChevronDown,
  IconInbox,
  IconLayoutDashboard,
  IconListCheck,
  IconMail,
  IconMenu2,
  IconPhone,
  IconPlayerPlayFilled,
  IconUsers,
  IconX,
} from "@tabler/icons-react";
import ThemeToggle from "@/components/ui/ThemeToggle";
import SalesOsLogo from "@/components/ui/SalesOsLogo";
import { darkCss } from "@/lib/dark-css";
import { themeVars } from "@/components/landing/themeVars";

/** AuthModal reads this to prefill the email on the sign-up form (kept out of the URL). */
export const SIGNUP_EMAIL_KEY = "salesos:signup-email";

type NavItem = { label: string; id: string };
type NavGroup = { label: string; items: NavItem[] };

const NAV: (NavItem | NavGroup)[] = [
  {
    label: "Product",
    items: [
      { label: "Features", id: "features" },
      { label: "Channels", id: "channels" },
      { label: "Integrations", id: "integrations" },
    ],
  },
  {
    label: "Customers",
    items: [
      { label: "Saved calls", id: "demos" },
      { label: "Stories", id: "stories" },
    ],
  },
  { label: "How it works", id: "how-it-works" },
  { label: "Pricing", id: "pricing" },
  { label: "Contact", id: "contact" },
];

const FLAT_NAV: NavItem[] = NAV.flatMap((n) => ("items" in n ? n.items : [n]));

/** The app shell scrolls an inner div, not the window: find whichever one actually scrolls. */
function findScroller(el: HTMLElement | null): HTMLElement | Window {
  for (let n = el?.parentElement; n; n = n.parentElement) {
    const oy = getComputedStyle(n).overflowY;
    if ((oy === "auto" || oy === "scroll") && n.scrollHeight > n.clientHeight + 1) return n;
  }
  return window;
}

function scrollToSection(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "start" });
  history.replaceState(null, "", `#${id}`);
}

const THEME_CSS =
  themeVars(".hr-root", {
    light: {
      "--hr-bg": "#f8faf7",
      "--hr-ink": "#0f1a13",
      "--hr-text2": "#4a5a50",
      "--hr-muted": "#7d8a82",
      "--hr-accent": "#1f7a3a",
      "--hr-accent2": "#3fa45c",
      "--hr-glow1": "rgba(61,184,90,0.24)",
      "--hr-glow2": "rgba(245,213,71,0.26)",
      "--hr-grid": "rgba(15,26,19,0.045)",
      "--hr-glass": "rgba(248,250,247,0.78)",
      "--hr-pill": "#ffffff",
      "--hr-pill-shadow": "0 10px 30px -14px rgba(15,26,19,0.22)",
      "--hr-solid": "#0f1a13",
      "--hr-solid-text": "#ffffff",
      "--hr-line": "rgba(31,122,58,0.32)",
      "--hr-menu": "#ffffff",
      "--hr-hover": "rgba(15,26,19,0.05)",
      "--db-bg": "#ffffff",
      "--db-side": "#f5f8f4",
      "--db-card": "#f2f6f1",
      "--db-ink": "#0f1a13",
      "--db-muted": "#7d8a82",
      "--db-grid": "rgba(15,26,19,0.06)",
      "--db-shadow": "0 40px 80px -40px rgba(15,26,19,0.35), 0 12px 30px -18px rgba(15,26,19,0.18)",
    },
    dark: {
      "--hr-bg": "#07100b",
      "--hr-ink": "#f2f7f3",
      "--hr-text2": "#b9c8bd",
      "--hr-muted": "#8ea398",
      "--hr-accent": "#3db85a",
      "--hr-accent2": "#8fd9a0",
      "--hr-glow1": "rgba(61,184,90,0.16)",
      "--hr-glow2": "rgba(245,213,71,0.06)",
      "--hr-grid": "rgba(255,255,255,0.035)",
      "--hr-glass": "rgba(7,16,11,0.74)",
      "--hr-pill": "#121a14",
      "--hr-pill-shadow": "0 10px 30px -14px rgba(0,0,0,0.7)",
      "--hr-solid": "#f2f7f3",
      "--hr-solid-text": "#07100b",
      "--hr-line": "rgba(61,184,90,0.38)",
      "--hr-menu": "#121a14",
      "--hr-hover": "rgba(255,255,255,0.06)",
      "--db-bg": "#0f1712",
      "--db-side": "#0b120e",
      "--db-card": "#16211a",
      "--db-ink": "#f2f7f3",
      "--db-muted": "#8ea398",
      "--db-grid": "rgba(255,255,255,0.06)",
      "--db-shadow": "0 40px 80px -40px rgba(0,0,0,0.9), 0 12px 30px -18px rgba(0,0,0,0.6)",
    },
  }) +
  `
.hr-logo-dark { display: none !important; }
${darkCss(".hr-logo-light", "display: none !important;")}
${darkCss(".hr-logo-dark", "display: inline-flex !important;")}
`;

/* ---------------- dashboard mock ---------------- */

const SIDE = [
  { Icon: IconLayoutDashboard, label: "Overview", active: true },
  { Icon: IconUsers, label: "Leads" },
  { Icon: IconListCheck, label: "Sequences" },
  { Icon: IconInbox, label: "Inbox", badge: "3" },
  { Icon: IconPhone, label: "Calls" },
  { Icon: IconChartBar, label: "Analytics" },
];

const KPIS = [
  { label: "Leads contacted", value: "248", delta: "+18%" },
  { label: "Replies", value: "37", delta: "+9" },
  { label: "AI calls", value: "12", delta: "+4" },
  { label: "Meetings booked", value: "6", delta: "+2" },
];

// Replies per day, split by channel (mock data for the illustration).
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const SERIES = {
  email: [3, 4, 2, 5, 4, 2, 1],
  wa: [4, 6, 5, 7, 8, 4, 3],
  voice: [1, 2, 2, 3, 3, 1, 1],
};

const TOP_LEADS = [
  { initials: "DB", name: "Deepu Bhai", co: "DeepuTech", status: "Replied on WhatsApp", tone: "ok" },
  { initials: "DS", name: "Deepu Sharma", co: "SR Enterprises", status: "Call booked 3:30 pm", tone: "ok" },
  { initials: "RK", name: "Rajdeep Kumar", co: "Cloths Garments", status: "Exploring", tone: "warn" },
];

function ReplyChart() {
  const W = 420;
  const H = 150;
  const max = 14;
  const bw = W / DAYS.length;
  return (
    <svg viewBox={`0 0 ${W} ${H + 18}`} width="100%" height="100%" preserveAspectRatio="none" aria-hidden className="db-chart-svg">
      {[0.25, 0.5, 0.75].map((g) => (
        <line key={g} x1="0" x2={W} y1={H * g} y2={H * g} stroke="var(--db-grid)" strokeWidth="1" />
      ))}
      {DAYS.map((d, i) => {
        const e = SERIES.email[i];
        const w = SERIES.wa[i];
        const v = SERIES.voice[i];
        const x = i * bw + bw * 0.28;
        const width = bw * 0.44;
        const hE = (e / max) * H;
        const hW = (w / max) * H;
        const hV = (v / max) * H;
        return (
          <g key={d} className="db-bar" style={{ animationDelay: `${300 + i * 70}ms` }}>
            <rect x={x} y={H - hE - hW - hV} width={width} height={hV} rx="3" fill="#f5c542" />
            <rect x={x} y={H - hE - hW} width={width} height={hW} fill="var(--hr-accent)" />
            <rect x={x} y={H - hE} width={width} height={hE} rx="3" fill="var(--hr-accent2)" opacity="0.55" />
            <text x={x + width / 2} y={H + 14} textAnchor="middle" fontSize="10" fill="var(--db-muted)">
              {d}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function DashboardMock() {
  return (
    <div className="db" aria-label="SalesOS dashboard preview" role="img">
      <div className="db-top">
        <span className="db-dots">
          <i />
          <i />
          <i />
        </span>
        <span className="db-title">SalesOS · Overview</span>
        <span className="db-live">
          <span className="db-live-dot" /> Agent running
        </span>
      </div>
      <div className="db-body">
        <aside className="db-side">
          {SIDE.map((s) => (
            <span key={s.label} className={`db-nav${s.active ? " is-on" : ""}`}>
              <s.Icon size={15} stroke={1.8} />
              {s.label}
              {s.badge ? <b className="db-badge">{s.badge}</b> : null}
            </span>
          ))}
        </aside>
        <div className="db-main">
          <div className="db-kpis">
            {KPIS.map((k) => (
              <div key={k.label} className="db-kpi">
                <span className="db-kpi-label">{k.label}</span>
                <span className="db-kpi-value">
                  {k.value} <em>{k.delta}</em>
                </span>
              </div>
            ))}
          </div>
          <div className="db-row">
            <div className="db-card db-chart">
              <div className="db-card-head">
                <span>Replies this week</span>
                <span className="db-legend">
                  <i style={{ background: "var(--hr-accent2)", opacity: 0.55 }} /> Email
                  <i style={{ background: "var(--hr-accent)" }} /> WhatsApp
                  <i style={{ background: "#f5c542" }} /> Voice
                </span>
              </div>
              <div className="db-chart-box">
                <ReplyChart />
              </div>
            </div>
            <div className="db-card db-leads">
              <div className="db-card-head">
                <span>Top leads</span>
                <span className="db-link">View all</span>
              </div>
              {TOP_LEADS.map((l) => (
                <div key={l.name} className="db-lead">
                  <span className="db-av">{l.initials}</span>
                  <span className="db-lead-text">
                    <b>{l.name}</b>
                    <small>{l.co}</small>
                  </span>
                  <span className={`db-chip is-${l.tone}`}>{l.status}</span>
                </div>
              ))}
              <div className="db-banner">
                <span className="db-banner-icon">
                  <IconBrandWhatsapp size={15} stroke={1.9} />
                </span>
                <span>
                  <b>Clinic follow-up</b> is live
                  <small>Next: WhatsApp to 14 leads at 3:30 pm</small>
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------------- hero ---------------- */

export default function HeroSection({ onSignup, onLogin }: { onSignup: () => void; onLogin: () => void }) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const rootRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const scroller = findScroller(rootRef.current);
    const top = () => (scroller === window ? window.scrollY : (scroller as HTMLElement).scrollTop);
    const onScroll = () => setScrolled(top() > 12);
    onScroll();
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => scroller.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const go = (e: MouseEvent<HTMLAnchorElement>, id: string) => {
    e.preventDefault();
    setOpen(false);
    scrollToSection(id);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = email.trim();
    try {
      if (v) sessionStorage.setItem(SIGNUP_EMAIL_KEY, v);
    } catch {
      /* storage blocked: sign-up still opens, just without the prefill */
    }
    onSignup();
  };

  return (
    <header className="hr-root" ref={rootRef}>
      <style>{THEME_CSS}</style>

      {/* ---------- nav ---------- */}
      <nav className={`hr-nav${scrolled ? " is-scrolled" : ""}`} aria-label="Main">
        <div className="hr-nav-inner">
          <a href="#" className="hr-brand" onClick={(e) => { e.preventDefault(); findScroller(rootRef.current).scrollTo({ top: 0, behavior: "smooth" }); }} aria-label="SalesOS home">
            <span className="hr-logo-light"><SalesOsLogo height={28} /></span>
            <span className="hr-logo-dark"><SalesOsLogo onDark height={28} /></span>
          </a>

          <div className="hr-links">
            {NAV.map((n) =>
              "items" in n ? (
                <div key={n.label} className="hr-dd">
                  <button type="button" className="hr-link" aria-haspopup="true">
                    {n.label} <IconChevronDown size={14} stroke={2} />
                  </button>
                  <div className="hr-dd-menu">
                    <div className="hr-dd-panel">
                      {n.items.map((it) => (
                        <a key={it.id} href={`#${it.id}`} onClick={(e) => go(e, it.id)} className="hr-dd-item">
                          {it.label}
                        </a>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <a key={n.id} href={`#${n.id}`} onClick={(e) => go(e, n.id)} className="hr-link">
                  {n.label}
                </a>
              ),
            )}
          </div>

          <div className="hr-actions">
            <ThemeToggle />
            <button type="button" className="hr-login" onClick={onLogin}>
              Log in
            </button>
            <button type="button" className="hr-signup" onClick={onSignup}>
              Request workspace
            </button>
          </div>

          <div className="hr-mobile-actions">
            <ThemeToggle />
            <button type="button" className="hr-burger" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
              {open ? <IconX size={20} /> : <IconMenu2 size={20} />}
            </button>
          </div>
        </div>
      </nav>

      {/* ---------- phone drawer ---------- */}
      <div className={`hr-drawer${open ? " is-open" : ""}`} aria-hidden={!open}>
        <button type="button" className="hr-scrim" aria-label="Close menu" onClick={() => setOpen(false)} tabIndex={open ? 0 : -1} />
        <aside className="hr-sheet" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="hr-sheet-head">
            <span className="hr-logo-light"><SalesOsLogo height={26} /></span>
            <span className="hr-logo-dark"><SalesOsLogo onDark height={26} /></span>
            <button type="button" className="hr-burger" aria-label="Close menu" onClick={() => setOpen(false)}>
              <IconX size={20} />
            </button>
          </div>
          <div className="hr-sheet-links">
            {FLAT_NAV.map((it) => (
              <a key={it.id} href={`#${it.id}`} onClick={(e) => go(e, it.id)} tabIndex={open ? 0 : -1}>
                {it.label}
              </a>
            ))}
          </div>
          <div className="hr-sheet-cta">
            <button type="button" className="hr-sheet-login" onClick={() => { setOpen(false); onLogin(); }} tabIndex={open ? 0 : -1}>
              Log in
            </button>
            <button type="button" className="hr-signup" onClick={() => { setOpen(false); onSignup(); }} tabIndex={open ? 0 : -1}>
              Request workspace
            </button>
          </div>
        </aside>
      </div>

      {/* ---------- hero body ---------- */}
      <div className="hr-hero">
        <div className="hr-bgfx" aria-hidden>
          <span className="hr-grid" />
          <span className="hr-glow hr-glow-a" />
          <span className="hr-glow hr-glow-b" />
          <span className="hr-glow hr-glow-c" />
        </div>

        <div className="hr-copy">
          <a href="#demos" className="hr-announce" onClick={(e) => go(e, "demos")}>
            <span className="hr-announce-tag">
              <IconPlayerPlayFilled size={10} /> Listen
            </span>
            <span className="hr-announce-text">A real AI sales call in Hindi</span>
            <IconArrowRight size={14} stroke={2} />
          </a>

          <h1 className="hr-h1">
            An AI sales agent
            <br />
            <span className="hr-grad" data-rubber-skip="">
              for your whole pipeline
            </span>
          </h1>

          <p className="hr-sub">
            It emails, WhatsApps and calls your leads in Hindi or English, then books the meetings. Your team only talks to people who replied.
          </p>

          <form className="hr-form" onSubmit={submit}>
            <IconMail size={18} stroke={1.8} className="hr-form-icon" aria-hidden />
            <input
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="Your work email"
              aria-label="Work email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <button type="submit" className="hr-cta">
              Get started <IconArrowRight size={16} stroke={2.2} />
            </button>
          </form>

          <p className="hr-facts">
            <span>Email · WhatsApp · Voice</span>
            <i />
            <span>Runs 24/7</span>
            <i />
            <span>Set up in 5 minutes</span>
          </p>
        </div>

        <div className="hr-stage">
          {/* thin curved connectors from the form out to the dashboard corners */}
          <div className="hr-wirebox" aria-hidden>
            <svg className="hr-wires" viewBox="0 0 1000 220" preserveAspectRatio="none">
              <path d="M 400 0 C 400 110, 60 60, 40 220" />
              <path d="M 600 0 C 600 110, 940 60, 960 220" />
              <path d="M 450 0 C 450 130, 250 120, 240 220" className="hr-wire-soft" />
              <path d="M 550 0 C 550 130, 750 120, 760 220" className="hr-wire-soft" />
            </svg>
            <span className="hr-dot" style={{ left: "40%", top: 0 }} />
            <span className="hr-dot" style={{ left: "60%", top: 0 }} />
            <span className="hr-dot" style={{ left: "4%", top: "100%" }} />
            <span className="hr-dot" style={{ left: "96%", top: "100%" }} />
            <span className="hr-dot hr-dot-sm" style={{ left: "24%", top: "100%" }} />
            <span className="hr-dot hr-dot-sm" style={{ left: "76%", top: "100%" }} />
          </div>

          <div className="hr-shot">
            <DashboardMock />
          </div>
        </div>

        <div className="hr-proof">
          <span>Real calls in our voice inbox</span>
          <a href="#demos" onClick={(e) => go(e, "demos")}>
            DeepuTech
          </a>
          <a href="#demos" onClick={(e) => go(e, "demos")}>
            Cloths Garments
          </a>
          <a href="#demos" onClick={(e) => go(e, "demos")}>
            SR Enterprises
          </a>
        </div>
      </div>

      <style>{CSS}</style>
    </header>
  );
}

const CSS = `
.hr-root { position: relative; color: var(--hr-ink); }

/* nav */
.hr-nav { position: fixed; inset: 0 0 auto 0; z-index: 60; height: 68px; transition: background 0.25s ease, box-shadow 0.25s ease, backdrop-filter 0.25s ease; }
.hr-nav.is-scrolled { background: var(--hr-glass); backdrop-filter: saturate(1.4) blur(14px); -webkit-backdrop-filter: saturate(1.4) blur(14px); box-shadow: 0 8px 24px -20px rgba(0,0,0,0.4); }
.hr-nav-inner { max-width: 1180px; height: 100%; margin: 0 auto; padding: 0 24px; display: flex; align-items: center; justify-content: space-between; gap: 16px; }
.hr-brand { display: inline-flex; text-decoration: none; }
.hr-links { display: flex; align-items: center; gap: 4px; }
.hr-link {
  display: inline-flex; align-items: center; gap: 4px;
  font: inherit; font-size: 14px; font-weight: 500; color: var(--hr-text2);
  background: none; border: none; cursor: pointer; text-decoration: none;
  padding: 8px 12px; border-radius: 999px; transition: color 0.2s ease, background 0.2s ease;
}
.hr-link:hover, .hr-dd:focus-within > .hr-link { color: var(--hr-ink); background: var(--hr-hover); }
.hr-dd { position: relative; }
.hr-dd-menu {
  position: absolute; top: 100%; left: 50%; padding-top: 8px;
  transform: translate(-50%, 6px); opacity: 0; pointer-events: none;
  transition: opacity 0.18s ease, transform 0.18s ease;
}
.hr-dd:hover .hr-dd-menu, .hr-dd:focus-within .hr-dd-menu { opacity: 1; pointer-events: auto; transform: translate(-50%, 0); }
.hr-dd-panel { min-width: 180px; padding: 6px; border-radius: 14px; background: var(--hr-menu); box-shadow: 0 20px 40px -18px rgba(0,0,0,0.35); }
.hr-dd-item { display: block; padding: 9px 12px; border-radius: 10px; font-size: 14px; color: var(--hr-ink); text-decoration: none; }
.hr-dd-item:hover, .hr-dd-item:focus-visible { background: var(--hr-hover); outline: none; }
.hr-actions, .hr-mobile-actions { display: flex; align-items: center; gap: 8px; }
.hr-mobile-actions { display: none; }
.hr-login { font: inherit; font-size: 14px; font-weight: 500; color: var(--hr-ink); background: none; border: none; cursor: pointer; padding: 8px 12px; }
.hr-signup {
  font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; white-space: nowrap;
  color: var(--hr-solid-text); background: var(--hr-solid); border: none;
  border-radius: 999px; padding: 9px 18px; transition: transform 0.2s ease, opacity 0.2s ease;
}
.hr-signup:hover { transform: translateY(-1px); opacity: 0.92; }
.hr-burger { display: inline-flex; align-items: center; justify-content: center; width: 38px; height: 38px; border-radius: 999px; border: none; background: none; color: var(--hr-ink); cursor: pointer; }
.hr-root :is(a, button, input):focus-visible { outline: 2px solid var(--hr-accent); outline-offset: 2px; }

/* drawer */
.hr-drawer { position: fixed; inset: 0; z-index: 80; pointer-events: none; }
.hr-drawer.is-open { pointer-events: auto; }
.hr-scrim { position: absolute; inset: 0; border: none; background: rgba(5,10,7,0); transition: background 0.22s ease; cursor: pointer; }
.hr-drawer.is-open .hr-scrim { background: rgba(5,10,7,0.45); }
.hr-sheet {
  position: absolute; top: 0; right: 0; bottom: 0; width: min(320px, 86vw);
  background: var(--hr-bg); padding: 14px 16px 20px; display: flex; flex-direction: column;
  transform: translateX(105%); transition: transform 0.28s cubic-bezier(0.16, 1, 0.3, 1);
  box-shadow: -20px 0 40px -20px rgba(0,0,0,0.4);
}
.hr-drawer.is-open .hr-sheet { transform: none; }
.hr-sheet-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; }
.hr-sheet-links { display: flex; flex-direction: column; gap: 2px; flex: 1; }
.hr-sheet-links a { padding: 12px; border-radius: 12px; font-size: 16px; font-weight: 500; color: var(--hr-ink); text-decoration: none; }
.hr-sheet-links a:hover { background: var(--hr-hover); }
.hr-sheet-cta { display: grid; gap: 10px; }
.hr-sheet-cta button { width: 100%; padding: 12px 16px; }
.hr-sheet-login { font: inherit; font-size: 15px; font-weight: 600; border: none; border-radius: 999px; background: var(--hr-hover); color: var(--hr-ink); cursor: pointer; }

/* hero */
.hr-hero { position: relative; padding: 132px 24px 0; overflow: hidden; background: var(--hr-bg); }
.hr-hero::after { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 160px; background: linear-gradient(to bottom, transparent, var(--sos-landing-bg)); pointer-events: none; }
.hr-bgfx { position: absolute; inset: 0; pointer-events: none; }
.hr-grid {
  position: absolute; inset: 0;
  background-image: linear-gradient(var(--hr-grid) 1px, transparent 1px), linear-gradient(90deg, var(--hr-grid) 1px, transparent 1px);
  background-size: 56px 56px;
  mask-image: radial-gradient(ellipse 70% 55% at 50% 30%, #000 30%, transparent 75%);
  -webkit-mask-image: radial-gradient(ellipse 70% 55% at 50% 30%, #000 30%, transparent 75%);
}
.hr-glow { position: absolute; border-radius: 999px; filter: blur(70px); }
.hr-glow-a { width: 620px; height: 420px; left: 50%; top: 40px; transform: translateX(-70%); background: var(--hr-glow1); }
.hr-glow-b { width: 460px; height: 360px; left: 50%; top: 120px; transform: translateX(10%); background: var(--hr-glow2); }
.hr-glow-c { width: 900px; height: 420px; left: 50%; top: 560px; transform: translateX(-50%); background: var(--hr-glow1); opacity: 0.8; }

.hr-copy { position: relative; max-width: 760px; margin: 0 auto; text-align: center; }
.hr-announce {
  display: inline-flex; align-items: center; gap: 10px; padding: 5px 12px 5px 5px; margin-bottom: 26px;
  border-radius: 999px; background: var(--hr-pill); box-shadow: var(--hr-pill-shadow);
  font-size: 13.5px; color: var(--hr-text2); text-decoration: none; transition: transform 0.2s ease;
  animation: hrIn 0.6s cubic-bezier(.2,.8,.2,1) both;
}
.hr-announce:hover { transform: translateY(-1px); }
.hr-announce-tag { display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; border-radius: 999px; background: var(--hr-accent); color: #fff; font-size: 12px; font-weight: 600; }
.hr-announce-text { color: var(--hr-ink); }
.hr-h1 {
  margin: 0; font-family: var(--font-display); font-weight: 800;
  font-size: clamp(36px, 6.4vw, 72px); line-height: 1.02; letter-spacing: -0.045em; color: var(--hr-ink);
  animation: hrIn 0.7s cubic-bezier(.2,.8,.2,1) 0.06s both;
}
.hr-grad { background: linear-gradient(90deg, var(--hr-accent), var(--hr-accent2)); -webkit-background-clip: text; background-clip: text; color: transparent; }
.hr-sub { max-width: 560px; margin: 22px auto 0; font-size: 17px; line-height: 1.6; color: var(--hr-text2); animation: hrIn 0.7s cubic-bezier(.2,.8,.2,1) 0.12s both; }
.hr-form {
  position: relative; display: flex; align-items: center; gap: 8px;
  max-width: 460px; margin: 30px auto 0; padding: 6px 6px 6px 44px;
  border-radius: 999px; background: var(--hr-pill); box-shadow: var(--hr-pill-shadow);
  animation: hrIn 0.7s cubic-bezier(.2,.8,.2,1) 0.18s both;
}
.hr-form-icon { position: absolute; left: 16px; color: var(--hr-muted); }
.hr-form input { flex: 1; min-width: 0; border: none; background: transparent; font: inherit; font-size: 15px; color: var(--hr-ink); padding: 10px 0; }
.hr-form input::placeholder { color: var(--hr-muted); }
.hr-form input:focus-visible { outline: none; }
.hr-form:focus-within { box-shadow: var(--hr-pill-shadow), 0 0 0 2px color-mix(in srgb, var(--hr-accent) 45%, transparent); }
.hr-cta {
  display: inline-flex; align-items: center; gap: 6px; flex-shrink: 0;
  font: inherit; font-size: 15px; font-weight: 700; color: #122016; background: #f5d547;
  border: none; border-radius: 999px; padding: 12px 20px; cursor: pointer;
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}
.hr-cta:hover { transform: translateY(-1px); box-shadow: 0 10px 24px -12px rgba(180,140,0,0.7); }
.hr-facts { display: flex; justify-content: center; align-items: center; flex-wrap: wrap; gap: 8px 12px; margin: 16px 0 0; font-size: 13px; color: var(--hr-muted); animation: hrIn 0.7s ease 0.24s both; }
.hr-facts i { width: 3px; height: 3px; border-radius: 999px; background: var(--hr-muted); opacity: 0.6; }

/* stage + wires */
.hr-stage { position: relative; max-width: 1120px; margin: 22px auto 0; }
.hr-wirebox { position: relative; height: 130px; }
.hr-wires { display: block; width: 100%; height: 100%; overflow: visible; }
.hr-wires path { fill: none; stroke: var(--hr-line); stroke-width: 1.3; vector-effect: non-scaling-stroke; stroke-dasharray: 1400; stroke-dashoffset: 1400; animation: hrDraw 1.4s cubic-bezier(.3,.7,.2,1) 0.35s forwards; }
.hr-wires .hr-wire-soft { opacity: 0.55; }
.hr-dot {
  position: absolute; width: 9px; height: 9px; margin: -4.5px 0 0 -4.5px; border-radius: 999px;
  background: var(--hr-bg); box-shadow: 0 0 0 2px var(--hr-accent); animation: hrIn 0.5s ease 1.2s both;
}
.hr-dot-sm { width: 7px; height: 7px; margin: -3.5px 0 0 -3.5px; }
.hr-shot { position: relative; z-index: 2; margin-top: -2px; animation: hrUp 0.9s cubic-bezier(.2,.8,.2,1) 0.3s both; }

.hr-proof { position: relative; z-index: 3; display: flex; justify-content: center; align-items: center; flex-wrap: wrap; gap: 10px 28px; padding: 34px 0 40px; font-size: 13px; color: var(--hr-muted); }
.hr-proof a { font-family: var(--font-display); font-size: 17px; font-weight: 700; letter-spacing: -0.02em; color: var(--hr-muted); text-decoration: none; opacity: 0.85; transition: color 0.2s ease, opacity 0.2s ease; }
.hr-proof a:hover { color: var(--hr-ink); opacity: 1; }

/* dashboard */
.db { border-radius: 20px; background: var(--db-bg); box-shadow: var(--db-shadow); overflow: hidden; text-align: left; color: var(--db-ink); }
.db-top { display: flex; align-items: center; gap: 12px; padding: 12px 16px; background: var(--db-side); font-size: 12.5px; color: var(--db-muted); }
.db-dots { display: inline-flex; gap: 6px; }
.db-dots i { width: 10px; height: 10px; border-radius: 999px; background: var(--db-grid); }
.db-dots i:nth-child(1) { background: #ff6159; } .db-dots i:nth-child(2) { background: #ffbd2e; } .db-dots i:nth-child(3) { background: #28c941; }
.db-title { flex: 1; text-align: center; font-weight: 500; }
.db-live { display: inline-flex; align-items: center; gap: 6px; font-weight: 600; color: var(--hr-accent); }
.db-live-dot { width: 7px; height: 7px; border-radius: 999px; background: var(--hr-accent); animation: hrPulse 1.8s ease-in-out infinite; }
.db-body { display: grid; grid-template-columns: 188px minmax(0, 1fr); min-height: 380px; }
.db-side { display: flex; flex-direction: column; gap: 2px; padding: 14px 10px; background: var(--db-side); }
.db-nav { display: flex; align-items: center; gap: 10px; padding: 9px 10px; border-radius: 10px; font-size: 13px; color: var(--db-muted); }
.db-nav.is-on { background: var(--db-bg); color: var(--db-ink); font-weight: 600; box-shadow: 0 4px 12px -8px rgba(0,0,0,0.3); }
.db-nav.is-on svg { color: var(--hr-accent); }
.db-badge { margin-left: auto; font-size: 10.5px; font-weight: 700; color: #fff; background: var(--hr-accent); border-radius: 999px; padding: 1px 7px; }
.db-main { padding: 18px; display: flex; flex-direction: column; gap: 14px; }
.db-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
.db-kpi { padding: 12px 14px; border-radius: 14px; background: var(--db-card); display: flex; flex-direction: column; gap: 4px; }
.db-kpi-label { font-size: 11.5px; color: var(--db-muted); }
.db-kpi-value { font-family: var(--font-display); font-size: 22px; font-weight: 700; letter-spacing: -0.02em; }
.db-kpi-value em { font-style: normal; font-size: 11.5px; font-weight: 600; color: var(--hr-accent); margin-left: 4px; }
.db-row { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); gap: 12px; flex: 1; }
.db-card { padding: 14px; border-radius: 16px; background: var(--db-card); display: flex; flex-direction: column; gap: 10px; }
.db-card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 13px; font-weight: 600; }
.db-legend { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 500; color: var(--db-muted); }
.db-legend i { width: 8px; height: 8px; border-radius: 2px; margin-left: 6px; }
.db-chart-box { flex: 1; min-height: 160px; }
.db-chart-svg { display: block; }
.db-bar { transform-origin: 0 150px; animation: hrGrow 0.7s cubic-bezier(.2,.8,.2,1) both; }
.db-link { font-size: 11.5px; font-weight: 600; color: var(--hr-accent); }
.db-lead { display: flex; align-items: center; gap: 10px; padding: 8px; border-radius: 12px; background: var(--db-bg); }
.db-av { width: 30px; height: 30px; flex-shrink: 0; border-radius: 999px; display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 700; color: var(--hr-accent); background: color-mix(in srgb, var(--hr-accent) 14%, transparent); }
.db-lead-text { display: flex; flex-direction: column; min-width: 0; flex: 1; }
.db-lead-text b { font-size: 12.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.db-lead-text small { font-size: 11px; color: var(--db-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.db-chip { flex-shrink: 0; font-size: 10.5px; font-weight: 600; padding: 3px 8px; border-radius: 999px; white-space: nowrap; }
.db-chip.is-ok { color: var(--hr-accent); background: color-mix(in srgb, var(--hr-accent) 13%, transparent); }
.db-chip.is-warn { color: #b7791f; background: rgba(245,197,66,0.18); }
.db-banner { margin-top: auto; display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 12px; background: linear-gradient(120deg, color-mix(in srgb, var(--hr-accent) 16%, transparent), color-mix(in srgb, #f5d547 16%, transparent)); font-size: 12.5px; }
.db-banner b { font-weight: 600; }
.db-banner small { display: block; font-size: 11px; color: var(--db-muted); margin-top: 1px; }
.db-banner-icon { width: 28px; height: 28px; flex-shrink: 0; border-radius: 9px; display: flex; align-items: center; justify-content: center; background: var(--hr-accent); color: #fff; }

@keyframes hrIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
@keyframes hrUp { from { opacity: 0; transform: translateY(40px) scale(0.98); } to { opacity: 1; transform: none; } }
@keyframes hrDraw { to { stroke-dashoffset: 0; } }
@keyframes hrGrow { from { transform: scaleY(0); } to { transform: scaleY(1); } }
@keyframes hrPulse { 50% { opacity: 0.35; } }

@media (hover: hover) {
  .hr-shot { transition: transform 0.4s cubic-bezier(.2,.8,.2,1); }
  .hr-stage:hover .hr-shot { transform: translateY(-4px); }
}
@media (prefers-reduced-motion: reduce) {
  .hr-root *, .hr-root *::before, .hr-root *::after { animation: none !important; transition: none !important; }
  .hr-wires path { stroke-dashoffset: 0; }
}

/* tablet */
@media (max-width: 980px) {
  .hr-links, .hr-actions { display: none; }
  .hr-mobile-actions { display: flex; }
  .db-body { grid-template-columns: 150px minmax(0, 1fr); }
  .db-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 760px) {
  .db-side { display: none; }
  .db-body { grid-template-columns: minmax(0, 1fr); }
  .db-row { grid-template-columns: minmax(0, 1fr); }
  .hr-wirebox { height: 80px; }
  .hr-dot-sm { display: none; }
}
/* phone */
@media (max-width: 560px) {
  .hr-nav-inner { padding: 0 16px; }
  .hr-hero { padding: 104px 16px 0; }
  .hr-announce { font-size: 12.5px; margin-bottom: 20px; }
  .hr-sub { font-size: 15.5px; margin-top: 16px; }
  .hr-form { margin-top: 24px; padding: 5px 5px 5px 40px; }
  .hr-form-icon { left: 14px; }
  .hr-cta { padding: 11px 14px; font-size: 14px; }
  .hr-facts { font-size: 12px; }
  .hr-wirebox { display: none; }
  .hr-stage { margin-top: 32px; }
  .db { border-radius: 16px; }
  .hr-shot { max-height: 430px; overflow: hidden; -webkit-mask-image: linear-gradient(#000 72%, transparent); mask-image: linear-gradient(#000 72%, transparent); }
  .db-title { display: none; }
  .db-main { padding: 12px; gap: 10px; }
  .db-kpi-value { font-size: 19px; }
  .db-legend { display: none; }
  .hr-proof { gap: 8px 18px; padding: 28px 0 32px; }
  .hr-proof span { width: 100%; text-align: center; }
  .hr-proof a { font-size: 15px; }
}
`;
