import { darkCss } from "@/lib/dark-css";

/** CSS custom properties for a section: light values, plus dark ones via the shared darkCss helper. */
export function themeVars(scope: string, v: { light: Record<string, string>; dark: Record<string, string> }) {
  const block = (o: Record<string, string>) => Object.entries(o).map(([k, val]) => ` ${k}: ${val};`).join("");
  return `${scope} {${block(v.light)} }\n${darkCss(scope, block(v.dark))}`;
}
