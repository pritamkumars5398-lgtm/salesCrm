export type Theme = "light" | "dark" | "system";

export const THEME_STORAGE_KEY = "sa_theme";

const SWITCH_MS = 420;

/** Where the last theme pick happened, so the reveal can grow from there. */
let origin: { x: number; y: number } | null = null;
let initialised = false;
let watchingSystem = false;

/** Call with the click event of a theme option before setTheme(). */
export function rememberThemeOrigin(e: { clientX: number; clientY: number }) {
  origin = { x: e.clientX, y: e.clientY };
}

function systemIsDark() {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

/** The theme actually on screen ("system" resolved through the OS setting). */
function resolved(attr: string | null): "light" | "dark" {
  if (attr === "light" || attr === "dark") return attr;
  return systemIsDark() ? "dark" : "light";
}

function reducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

type ViewTransitionDoc = Document & {
  startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> };
};

/**
 * Runs `change` (which flips the theme) with a smooth hand-over:
 * - View Transitions (Chrome, Edge, Safari 18+): a circle reveal from the
 *   click point, or a soft cross-fade when there is no click point;
 * - other browsers: colours, backgrounds and borders ease for a moment
 *   (`html.theme-fading` in globals.css), removed again right after.
 * Reduced motion means an instant switch.
 */
function smoothly(change: () => void) {
  const root = document.documentElement;
  const doc = document as ViewTransitionDoc;
  const from = origin;
  origin = null;
  if (reducedMotion()) {
    change();
    return;
  }
  if (doc.startViewTransition) {
    root.classList.add(from ? "theme-vt-reveal" : "theme-vt-fade");
    const vt = doc.startViewTransition(change);
    if (from) {
      const r = Math.hypot(
        Math.max(from.x, window.innerWidth - from.x),
        Math.max(from.y, window.innerHeight - from.y),
      );
      vt.ready
        .then(() => {
          root.animate(
            { clipPath: [`circle(0px at ${from.x}px ${from.y}px)`, `circle(${r}px at ${from.x}px ${from.y}px)`] },
            { duration: SWITCH_MS + 80, easing: "cubic-bezier(.4,0,.2,1)", pseudoElement: "::view-transition-new(root)" },
          );
        })
        .catch(() => {});
    }
    vt.finished.finally(() => root.classList.remove("theme-vt-reveal", "theme-vt-fade"));
    return;
  }
  root.classList.add("theme-fading");
  void getComputedStyle(root).color; // settle the old look so the change transitions
  change();
  window.setTimeout(() => root.classList.remove("theme-fading"), SWITCH_MS + 60);
}

/** In "system" mode, also ease the switch when the OS flips light/dark. */
function watchSystem() {
  if (watchingSystem) return;
  watchingSystem = true;
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  mq.addEventListener("change", (e) => {
    const root = document.documentElement;
    if (root.hasAttribute("data-theme")) return; // not in system mode
    // The OS already flipped. Pin the old look, then hand over smoothly to the
    // new one and go back to following the OS.
    root.setAttribute("data-theme", e.matches ? "light" : "dark");
    requestAnimationFrame(() =>
      smoothly(() => {
        root.removeAttribute("data-theme");
      }),
    );
  });
}

/**
 * Writes the choice to <html data-theme>. "system" removes the attribute so the
 * `prefers-color-scheme` rules in globals.css take over. Default is light.
 * The first call (page load) is instant; later switches are animated.
 */
export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  const write = () => {
    if (theme === "system") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", theme);
  };
  watchSystem();
  const before = resolved(root.getAttribute("data-theme"));
  const after = resolved(theme === "system" ? null : theme);
  if (!initialised || before === after) {
    initialised = true;
    origin = null;
    write();
    return;
  }
  smoothly(write);
}

export function readStoredTheme(): Theme {
  if (typeof window === "undefined") return "light";
  const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
  return stored === "light" || stored === "dark" || stored === "system" ? stored : "light";
}

/**
 * Runs before first paint (inlined in <head>) so the chosen theme is already on
 * <html> when React hydrates. Default is light (white) when nothing is stored.
 */
export const THEME_INIT_SCRIPT = `
(function () {
  try {
    var t = localStorage.getItem("${THEME_STORAGE_KEY}");
    if (t === "dark") {
      document.documentElement.setAttribute("data-theme", "dark");
    } else if (t === "system") {
      document.documentElement.removeAttribute("data-theme");
    } else {
      // "light" or unset - always start on white theme
      document.documentElement.setAttribute("data-theme", "light");
    }
  } catch (e) {
    document.documentElement.setAttribute("data-theme", "light");
  }
})();
`;
