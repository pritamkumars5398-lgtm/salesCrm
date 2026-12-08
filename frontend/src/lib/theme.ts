export type Theme = "light" | "dark" | "system";

export const THEME_STORAGE_KEY = "sa_theme";

/**
 * Writes the choice to <html data-theme>. "system" removes the attribute so the
 * `prefers-color-scheme` rules in globals.css take over. Default is light.
 */
export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  if (theme === "system") {
    root.removeAttribute("data-theme");
  } else {
    root.setAttribute("data-theme", theme);
  }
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
