"use client";
import { useEffect, useRef } from "react";
import Link from "next/link";
import SalesOsLogo from "@/components/ui/SalesOsLogo";
import { darkCss } from "@/lib/dark-css";
import { createMountainArt, type MountainArt } from "./footerArt";


type FooterLink = { label: string; href: string };

const COLUMNS: { title: string; links: FooterLink[] }[] = [
  {
    title: "Product",
    links: [
      { label: "Features", href: "/#features" },
      { label: "Pricing", href: "/#pricing" },
      { label: "Demos", href: "/#demos" },
    ],
  },
  {
    title: "Company",
    links: [
      { label: "Contact", href: "/#contact" },
      { label: "Request access", href: "/request-access" },
      { label: "Log in", href: "/login" },
    ],
  },
  {
    title: "Resources",
    links: [
      { label: "Channels", href: "/#channels" },
      { label: "Integrations", href: "/#integrations" },
      { label: "How it works", href: "/#how-it-works" },
      { label: "Stories", href: "/#stories" },
    ],
  },
  {
    title: "Legal",
    links: [
      { label: "Privacy", href: "/privacy" },
      { label: "Terms", href: "/terms" },
    ],
  },
];

/**
 * Site footer for the public pages (landing, privacy, terms).
 * `onAnchor` lets the landing page smooth-scroll its own sections instead of
 * doing a full hash navigation.
 */
export default function SiteFooter({ onAnchor }: { onAnchor?: (id: string) => void }) {
  function handleClick(e: React.MouseEvent<HTMLAnchorElement>, href: string) {
    if (!onAnchor || !href.startsWith("/#")) return;
    e.preventDefault();
    onAnchor(href.slice(2));
  }

  const footerRef = useRef<HTMLElement>(null);
  const artRef = useRef<MountainArt | null>(null);

  // Hover: particles react around the cursor and a spotlight follows it across
  // the wordmark. Mouse / pen only; touch keeps the still picture.
  useEffect(() => {
    const footer = footerRef.current;
    if (!footer) return;
    const canvas = footer.querySelector<HTMLCanvasElement>(".sos-footer-mountain");
    const spans = Array.from(footer.querySelectorAll<HTMLElement>(".sos-wm-sales, .sos-wm-os"));
    const leave = () => {
      artRef.current?.setPointer(null);
      footer.style.setProperty("--spot", "0");
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      if (canvas) {
        const r = canvas.getBoundingClientRect();
        const x = e.clientX - r.left;
        const y = e.clientY - r.top;
        const inside = x >= 0 && y >= -40 && x <= r.width && y <= r.height;
        artRef.current?.setPointer(inside ? { x, y } : null);
      }
      for (const s of spans) {
        const r = s.getBoundingClientRect();
        s.style.setProperty("--mx", `${e.clientX - r.left}px`);
        s.style.setProperty("--my", `${e.clientY - r.top}px`);
      }
      footer.style.setProperty("--spot", "1");
    };
    const hidden = () => document.hidden && leave();
    footer.addEventListener("pointermove", move);
    footer.addEventListener("pointerleave", leave);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      footer.removeEventListener("pointermove", move);
      footer.removeEventListener("pointerleave", leave);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, []);

  return (
    <footer className="sos-footer" ref={footerRef}>
      <ParticleMountain artRef={artRef} />

      <div className="sos-footer-inner">
        <div className="sos-footer-top">
          <div className="sos-footer-brand">
            <SalesOsLogo onDark height={26} />
            <p className="sos-footer-tagline">
              AI outreach for sales teams that would rather close deals than chase them, every single day.
            </p>
            <div className="sos-footer-social">
              <a href="https://x.com" target="_blank" rel="noreferrer" aria-label="SalesOS on X">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231 5.45-6.231zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77z" />
                </svg>
              </a>
              <a href="https://www.linkedin.com" target="_blank" rel="noreferrer" aria-label="SalesOS on LinkedIn">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                  <path d="M20.45 20.45h-3.56v-5.57c0-1.33-.03-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.94v5.67H9.34V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0z" />
                </svg>
              </a>
            </div>
          </div>

          <nav className="sos-footer-cols" aria-label="Footer">
            {COLUMNS.map((col) => (
              <div key={col.title} className="sos-footer-col">
                <p className="sos-footer-heading">{col.title}</p>
                {col.links.map((l) => (
                  <Link key={l.label} href={l.href} onClick={(e) => handleClick(e, l.href)}>
                    {l.label}
                  </Link>
                ))}
              </div>
            ))}
          </nav>
        </div>

        <div className="sos-footer-bottom">
          <p>© {new Date().getFullYear()} SalesOS. All rights reserved.</p>
          <p>
            Made with <span aria-label="love">♥</span> by{" "}
            <Link href="/#contact" onClick={(e) => handleClick(e, "/#contact")} className="sos-footer-studio">
              the SalesOS team
            </Link>
          </p>
        </div>
      </div>

      <Wordmark />

      <style>{FOOTER_CSS}</style>
    </footer>
  );
}

/** Giant "SalesOS", sized on the client so the whole word fits edge to edge. */
function Wordmark() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = ref.current;
    const text = box?.firstElementChild as HTMLElement | null;
    if (!box || !text) return;
    const fit = () => {
      const base = parseFloat(getComputedStyle(text).fontSize) || 1;
      const width = text.getBoundingClientRect().width || 1;
      const target = box.clientWidth * 0.96; // small even margin on both sides
      text.style.fontSize = `${(base * target) / width}px`;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    document.fonts?.ready.then(fit).catch(() => {});
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={ref} className="sos-footer-wordmark" aria-hidden>
      <span>
        <span className="sos-wm-sales">Sales</span>
        <span className="sos-wm-os">OS</span>
      </span>
    </div>
  );
}

function ParticleMountain({ artRef }: { artRef: React.MutableRefObject<MountainArt | null> }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const art = createMountainArt(canvas);
    artRef.current = art;
    let lastW = 0;
    let frame = 0;
    const redraw = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => art.redraw());
    };
    const ro = new ResizeObserver(() => {
      const w = Math.round(canvas.getBoundingClientRect().width);
      if (w === lastW) return; // height-only changes don't need a redraw
      lastW = w;
      redraw();
    });
    ro.observe(canvas);
    // Theme switches change the token colours: redraw with the new ones. When
    // the theme switch is the plain colour-ease fallback (no View Transitions),
    // cross-fade from a snapshot of the old palette instead of jumping.
    const themeRedraw = () => {
      if (!document.documentElement.classList.contains("theme-fading")) return redraw();
      const ghost = document.createElement("canvas");
      ghost.width = canvas.width;
      ghost.height = canvas.height;
      ghost.className = canvas.className;
      ghost.setAttribute("aria-hidden", "true");
      ghost.getContext("2d")?.drawImage(canvas, 0, 0);
      ghost.style.transition = "opacity 420ms ease";
      canvas.after(ghost);
      redraw();
      requestAnimationFrame(() => requestAnimationFrame(() => (ghost.style.opacity = "0")));
      window.setTimeout(() => ghost.remove(), 500);
    };
    // (An OS light/dark flip in "system" mode also arrives here: applyTheme
    // pins and then releases data-theme around the change.)
    const mo = new MutationObserver(themeRedraw);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => {
      ro.disconnect();
      mo.disconnect();
      cancelAnimationFrame(frame);
      art.destroy();
      artRef.current = null;
    };
  }, [artRef]);

  return <canvas ref={ref} className="sos-footer-mountain" aria-hidden />;
}

const FOOTER_CSS = `
.sos-footer {
  /* Pull up over the section above so its background fills the rounded corners. */
  position: relative;
  z-index: 2;
  margin-top: -40px;
  overflow: hidden;
  --ft-bg: #0f1a13; /* brand-tinted near black */
  background: var(--ft-bg);
  color: #fff;
  border-radius: 40px 40px 0 0;
  font-family: var(--font-sans, Inter, sans-serif);
}
/* On a dark page the footer is close in tone, so trace its rounded top edge. */
${darkCss(".sos-footer", "--ft-bg: #132219; box-shadow: inset 0 1px 0 rgba(255,255,255,0.09);")}
.sos-footer-mountain {
  position: absolute;
  left: 0;
  bottom: 0;
  width: 100%;
  height: 78%;
  pointer-events: none;
  display: block;
}
.sos-footer-inner {
  position: relative;
  z-index: 2;
  max-width: 1180px;
  margin: 0 auto;
  padding: 72px 32px 0;
}
.sos-footer-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 48px;
}
.sos-footer-brand { max-width: 300px; }
.sos-footer-tagline {
  margin: 16px 0 0;
  font-size: 14px;
  line-height: 1.6;
  color: rgba(255,255,255,0.62);
}
.sos-footer-social { display: flex; gap: 10px; margin-top: 20px; }
.sos-footer-social a {
  width: 32px; height: 32px;
  display: inline-flex; align-items: center; justify-content: center;
  border-radius: 8px;
  color: rgba(255,255,255,0.75);
  background: rgba(255,255,255,0.06);
  border: 1px solid rgba(255,255,255,0.08);
  transition: color .15s ease, background .15s ease;
}
.sos-footer-social a:hover { color: #fff; background: rgba(255,255,255,0.12); }
.sos-footer-cols {
  display: grid;
  grid-template-columns: repeat(4, minmax(110px, auto));
  gap: 32px 56px;
}
.sos-footer-col { display: flex; flex-direction: column; gap: 12px; }
.sos-footer-heading {
  margin: 0 0 4px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: rgba(255,255,255,0.55);
}
.sos-footer-col a {
  font-size: 14px;
  color: rgba(255,255,255,0.72);
  text-decoration: none;
  transition: color .15s ease;
}
.sos-footer-col a:hover { color: #fff; }
.sos-footer-bottom {
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 24px;
  margin-top: 64px;
  font-size: 12.5px;
  color: rgba(255,255,255,0.62);
}
.sos-footer-bottom p { margin: 0; }
.sos-footer-studio {
  color: rgba(255,255,255,0.7);
  text-decoration: underline;
  text-underline-offset: 3px;
}
.sos-footer-studio:hover { color: #fff; }
.sos-footer-wordmark {
  position: relative;
  z-index: 1;
  margin-top: 12vw;
  text-align: center;
  white-space: nowrap;
  line-height: 0;
  pointer-events: none;
  user-select: none;
}
/* Font size is fitted in JS so the full word spans the width; the bottom of the
   letters is cut evenly by the footer edge. */
.sos-footer-wordmark > span {
  display: inline-block;
  font-family: var(--font-display);
  font-weight: 800;
  font-size: 22vw;
  line-height: 0.8;
  letter-spacing: -0.055em;
  margin-bottom: -0.2em;
}
.sos-wm-sales, .sos-wm-os {
  opacity: 0.9; /* let the particles show through a touch */
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}
/* Hover spotlight: --spot fades 0 -> 1, --mx/--my follow the cursor (set in JS). */
@property --spot { syntax: "<number>"; inherits: true; initial-value: 0; }
.sos-footer { --spot: 0; transition: --spot .45s ease; }
.sos-wm-sales {
  background-image:
    radial-gradient(circle 0.9em at var(--mx, 50%) var(--my, 50%), rgba(255,255,255,calc(var(--spot) * 0.95)), color-mix(in srgb, var(--sos-primary-light) calc(var(--spot) * 35%), transparent) 55%, transparent 100%),
    linear-gradient(180deg, #fff 0%, color-mix(in srgb, var(--sos-primary-light) 45%, #fff) 50%, color-mix(in srgb, var(--sos-primary) 60%, transparent) 100%);
}
.sos-wm-os {
  background-image:
    radial-gradient(circle 0.9em at var(--mx, 50%) var(--my, 50%), rgba(255,246,190,calc(var(--spot) * 0.95)), color-mix(in srgb, var(--sos-accent) calc(var(--spot) * 40%), transparent) 55%, transparent 100%),
    linear-gradient(180deg, var(--sos-accent) 0%, var(--sos-accent2) 55%, color-mix(in srgb, var(--sos-accent2) 45%, transparent) 100%);
}
@media (max-width: 860px) {
  .sos-footer { border-radius: 28px 28px 0 0; margin-top: -28px; }
  .sos-footer-inner { padding: 56px 22px 0; }
  .sos-footer-top { flex-direction: column; gap: 40px; }
  .sos-footer-cols { grid-template-columns: repeat(2, 1fr); gap: 32px 24px; width: 100%; }
  .sos-footer-bottom { flex-direction: column; margin-top: 44px; }
  .sos-footer-mountain { height: 72vw; }
  .sos-footer-wordmark { margin-top: 36vw; }
}
`;
