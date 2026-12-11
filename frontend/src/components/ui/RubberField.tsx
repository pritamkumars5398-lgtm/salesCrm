"use client";

import { useEffect } from "react";

/**
 * Site-wide soft rubber effect.
 * - Cards / logos / buttons: gentle magnetic pull + stretch
 * - Headings / logo wordmarks: per-letter rubber (subtle, springy)
 * Body paragraphs are NOT letter-split - that made text illegible.
 */

const BOX_SELECTOR = [
  "button",
  "a",
  ".card",
  ".glass",
  ".btn",
  ".pill",
  ".nav-item",
  "[data-rubber]",
  "img",
  "input",
  "select",
  "textarea",
].join(",");

/** Only short, display text - never body copy. */
const TEXT_SPLIT_SELECTOR = "h1, h2, h3, h4, [data-rubber-text]";

const SKIP_SELECTOR = "[data-rubber-skip], script, style, canvas, iframe";

type Body = {
  el: HTMLElement;
  x: number;
  y: number;
  sx: number;
  sy: number;
  rot: number;
  vx: number;
  vy: number;
  kind: "box" | "letter";
};

function smoothstep(t: number) {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function isCoarsePointer() {
  return window.matchMedia("(pointer: coarse)").matches;
}

function splitTextIntoLetters(root: HTMLElement) {
  if (root.dataset.rubberSplit === "1") return;
  if (root.querySelector("[data-rubber-letter]")) {
    root.dataset.rubberSplit = "1";
    return;
  }

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.textContent) return NodeFilter.FILTER_REJECT;
      const parent = node.parentElement;
      if (!parent || parent.closest(SKIP_SELECTOR)) return NodeFilter.FILTER_REJECT;
      if (parent.closest("[data-rubber-letter]")) return NodeFilter.FILTER_REJECT;
      if (/^(SCRIPT|STYLE|TEXTAREA|CODE|PRE|BUTTON|A|SVG)$/.test(parent.tagName)) {
        // Still allow splitting text inside heading wrappers; skip controls.
        if (/^(BUTTON|A|SVG|SCRIPT|STYLE|TEXTAREA|CODE|PRE)$/.test(parent.tagName)) {
          return NodeFilter.FILTER_REJECT;
        }
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  const textNodes: Text[] = [];
  while (walker.nextNode()) textNodes.push(walker.currentNode as Text);

  for (const textNode of textNodes) {
    const value = textNode.textContent ?? "";
    if (!value) continue;
    const frag = document.createDocumentFragment();
    // Letters of one word sit inside a no-wrap word span, and the spaces stay
    // plain text, so lines only break between words (never "pipelin / e").
    for (const part of value.split(/(\s+)/)) {
      if (!part) continue;
      if (/^\s+$/.test(part)) {
        frag.appendChild(document.createTextNode(part));
        continue;
      }
      const word = document.createElement("span");
      word.dataset.rubberWord = "1";
      word.style.display = "inline-block";
      word.style.whiteSpace = "nowrap";
      for (const ch of part) {
        const span = document.createElement("span");
        span.textContent = ch;
        span.dataset.rubberLetter = "1";
        span.style.display = "inline-block";
        span.style.whiteSpace = "pre";
        span.style.transformOrigin = "50% 50%";
        word.appendChild(span);
      }
      frag.appendChild(word);
    }
    textNode.parentNode?.replaceChild(frag, textNode);
  }
  root.dataset.rubberSplit = "1";
}

export default function RubberField() {
  useEffect(() => {
    if (prefersReducedMotion() || isCoarsePointer()) return;

    const bodies = new Map<HTMLElement, Body>();
    let mouse: { x: number; y: number } | null = null;
    let raf = 0;
    let scanAt = 0;

    const remember = (el: HTMLElement, kind: "box" | "letter") => {
      if (bodies.has(el)) return;
      if (el.closest(SKIP_SELECTOR)) return;
      if (!el.isConnected) return;

      // Don't stretch both a button and every letter inside it - double motion = mess.
      if (kind === "box") {
        if (el.querySelector("[data-rubber-letter]")) return;
        if (el.tagName === "IMG" && el.closest("button, a, .card, [data-rubber]")) return;
        if (el.tagName === "SVG" && el.closest("button, a, .card, [data-rubber]")) return;
      }

      bodies.set(el, {
        el,
        x: 0,
        y: 0,
        sx: 1,
        sy: 1,
        rot: 0,
        vx: 0,
        vy: 0,
        kind,
      });
      el.style.willChange = "transform";
      el.style.transformOrigin = "center center";
    };

    const scan = () => {
      document.querySelectorAll<HTMLElement>(TEXT_SPLIT_SELECTOR).forEach((el) => {
        if (el.closest(SKIP_SELECTOR)) return;
        try {
          splitTextIntoLetters(el);
        } catch {
          /* React may swap nodes mid-scan */
        }
      });

      document.querySelectorAll<HTMLElement>(BOX_SELECTOR).forEach((el) => remember(el, "box"));
      document.querySelectorAll<HTMLElement>("[data-rubber-letter]").forEach((el) => remember(el, "letter"));

      for (const [el] of bodies) {
        if (!el.isConnected) bodies.delete(el);
      }
    };

    const onMove = (e: MouseEvent) => {
      mouse = { x: e.clientX, y: e.clientY };
    };
    const onLeave = () => {
      mouse = null;
    };

    const apply = (body: Body) => {
      // Keep transforms tiny and readable - no wild rotation on letters.
      body.el.style.transform =
        `translate3d(${body.x.toFixed(2)}px, ${body.y.toFixed(2)}px, 0) ` +
        `scale(${body.sx.toFixed(3)}, ${body.sy.toFixed(3)}) ` +
        `rotate(${body.rot.toFixed(2)}deg)`;
    };

    const tick = (now: number) => {
      if (now - scanAt > 900) {
        scan();
        scanAt = now;
      }

      for (const body of bodies.values()) {
        const { el, kind } = body;
        const rect = el.getBoundingClientRect();
        if (rect.width < 1 || rect.height < 1) continue;

        const offscreen =
          rect.bottom < -80 ||
          rect.top > window.innerHeight + 80 ||
          rect.right < -80 ||
          rect.left > window.innerWidth + 80;

        let tx = 0;
        let ty = 0;
        let sx = 1;
        let sy = 1;
        let rot = 0;

        if (!offscreen && mouse) {
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          const dx = mouse.x - cx;
          const dy = mouse.y - cy;
          const dist = Math.hypot(dx, dy) || 0.0001;

          if (kind === "letter") {
            // Soft, short-range letter tug - stays readable.
            const radius = 70;
            if (dist < radius) {
              const t = smoothstep(1 - dist / radius);
              const max = 5.5; // px - was 18+, which caused overlaps
              tx = (dx / dist) * t * max;
              ty = (dy / dist) * t * max;
              const stretch = t * 0.06;
              sx = 1 + stretch;
              sy = 1 - stretch * 0.35;
              rot = (dx / 80) * t * 2.5;
            }
          } else {
            const radius = 120 + Math.min(60, Math.max(rect.width, rect.height) * 0.08);
            if (dist < radius) {
              const t = smoothstep(1 - dist / radius);
              const isContainer =
                el.classList.contains("card") ||
                el.classList.contains("glass") ||
                el.hasAttribute("data-rubber");
              const max = isContainer ? 14 : 10;
              tx = (dx / dist) * t * max;
              ty = (dy / dist) * t * max;
              const stretch = t * (isContainer ? 0.08 : 0.06);
              const angle = Math.atan2(dy, dx);
              sx = 1 + stretch * Math.abs(Math.cos(angle));
              sy = 1 + stretch * Math.abs(Math.sin(angle));
              sx = Math.min(1.12, Math.max(0.94, sx));
              sy = Math.min(1.12, Math.max(0.94, sy));
              rot = (dx / Math.max(rect.width, 48)) * t * 3;
            }
          }
        }

        // Critically-damped-ish spring for a smooth rubber settle.
        const stiffness = kind === "letter" ? 0.16 : 0.12;
        const damping = kind === "letter" ? 0.78 : 0.82;
        body.vx = (body.vx + (tx - body.x) * stiffness) * damping;
        body.vy = (body.vy + (ty - body.y) * stiffness) * damping;
        body.x += body.vx;
        body.y += body.vy;
        body.sx += (sx - body.sx) * 0.14;
        body.sy += (sy - body.sy) * 0.14;
        body.rot += (rot - body.rot) * 0.14;

        // Snap to rest when nearly still - avoids endless micro-jitter.
        if (
          Math.abs(body.x) < 0.02 &&
          Math.abs(body.y) < 0.02 &&
          Math.abs(body.vx) < 0.02 &&
          Math.abs(tx) < 0.01
        ) {
          body.x = 0;
          body.y = 0;
          body.vx = 0;
          body.vy = 0;
          body.sx = 1;
          body.sy = 1;
          body.rot = 0;
          if (el.style.transform) el.style.transform = "";
          continue;
        }

        apply(body);
      }

      raf = requestAnimationFrame(tick);
    };

    scan();
    window.addEventListener("mousemove", onMove, { passive: true });
    window.addEventListener("mouseleave", onLeave);
    raf = requestAnimationFrame(tick);

    const mo = new MutationObserver(() => {
      scanAt = 0;
    });
    mo.observe(document.body, { childList: true, subtree: true });

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseleave", onLeave);
      mo.disconnect();
      for (const body of bodies.values()) {
        body.el.style.transform = "";
        body.el.style.willChange = "";
      }
      bodies.clear();
    };
  }, []);

  return null;
}
