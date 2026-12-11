/**
 * Minimal but correct 5-field cron next-run calculator.
 * Supports wildcards, lists, ranges, and steps in every field, and standard
 * day-of-month / day-of-week OR semantics (when both are restricted, the job
 * fires if EITHER matches).
 *
 * Times are interpreted in Asia/Kolkata (IST) so the Schedules time picker
 * matches what Indian users expect, regardless of server UTC.
 */

export const CRON_TIMEZONE = process.env.CRON_TIMEZONE || "Asia/Kolkata";

/** Does `value` satisfy one cron field (star, list, range, or step)? */
function fieldMatches(field: string, value: number, min: number, max: number): boolean {
  for (const part of field.split(",")) {
    let expr = part;
    let step = 1;

    const slash = expr.indexOf("/");
    if (slash !== -1) {
      step = parseInt(expr.slice(slash + 1), 10);
      if (!Number.isFinite(step) || step <= 0) continue;
      expr = expr.slice(0, slash);
    }

    let start = min;
    let end = max;
    if (expr !== "*") {
      if (expr.includes("-")) {
        const [a, b] = expr.split("-").map((n) => parseInt(n, 10));
        if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
        start = a;
        end = b;
      } else {
        const n = parseInt(expr, 10);
        if (!Number.isFinite(n)) continue;
        // A bare number with a step (e.g. "5/10") means "from 5 to max, every 10".
        start = n;
        end = slash !== -1 ? max : n;
      }
    }

    if (value < start || value > end) continue;
    if ((value - start) % step === 0) return true;
  }
  return false;
}

const DOW_MAP: Record<string, number> = {
  Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
};

/** Calendar parts of `date` in the cron timezone. */
export function zonedParts(date: Date, timeZone = CRON_TIMEZONE): {
  minute: number; hour: number; day: number; month: number; dow: number;
} {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
    weekday: "short",
  });
  const bag: Record<string, string> = {};
  for (const p of fmt.formatToParts(date)) {
    if (p.type !== "literal") bag[p.type] = p.value;
  }
  return {
    minute: parseInt(bag.minute || "0", 10),
    hour: parseInt(bag.hour || "0", 10),
    day: parseInt(bag.day || "1", 10),
    month: parseInt(bag.month || "1", 10),
    dow: DOW_MAP[bag.weekday || "Sun"] ?? 0,
  };
}

/** True when the expression is a valid 5-field cron string. */
export function isValidCron(expression: string): boolean {
  const parts = expression.trim().split(/\s+/);
  if (parts.length !== 5) return false;
  // Each field must be non-empty and only use cron characters.
  return parts.every((p) => /^[\d*,\-\/]+$/.test(p) && p.length > 0);
}

/** Compute the next date a cron expression will fire strictly after `from` (IST wall clock). */
export function computeNextRun(expression: string, from: Date = new Date()): Date {
  const parts = expression.trim().split(/\s+/);
  if (parts.length !== 5) throw new Error("expected 5 cron fields");
  if (!isValidCron(expression)) throw new Error("invalid cron expression");
  const [minF, hourF, domF, monF, dowF] = parts;

  const next = new Date(from);
  next.setUTCSeconds(0, 0);
  // Step one minute so we never return `from` itself.
  next.setTime(next.getTime() + 60_000);

  const domRestricted = domF !== "*";
  const dowRestricted = dowF !== "*";

  // Search minute-by-minute up to ~1 year ahead - cheap and always correct.
  for (let i = 0; i < 366 * 24 * 60; i++) {
    const z = zonedParts(next);
    const dayByDom = fieldMatches(domF, z.day, 1, 31);
    const dayByDow = fieldMatches(dowF, z.dow, 0, 6);
    // Standard cron: if both day fields are set, either one matching is enough.
    const dayOk =
      domRestricted && dowRestricted ? dayByDom || dayByDow : dayByDom && dayByDow;

    if (
      dayOk &&
      fieldMatches(minF, z.minute, 0, 59) &&
      fieldMatches(hourF, z.hour, 0, 23) &&
      fieldMatches(monF, z.month, 1, 12)
    ) {
      return new Date(next);
    }
    next.setTime(next.getTime() + 60_000);
  }
  throw new Error("no next run found within a year");
}
