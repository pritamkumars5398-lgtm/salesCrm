/**
 * Wraps CSS declarations so they apply in dark mode: when the user picked dark
 * (`<html data-theme="dark">`) or picked "system" and the OS is dark (no
 * data-theme attribute). Same two cases globals.css handles for its tokens.
 */
export function darkCss(selector: string, declarations: string): string {
  return `html[data-theme="dark"] ${selector} {${declarations}}
@media (prefers-color-scheme: dark) {
  html:not([data-theme="light"]) ${selector} {${declarations}}
}`;
}
