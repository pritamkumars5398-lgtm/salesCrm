"use client";
import { useMemo, type CSSProperties } from "react";
import cronstrue from "cronstrue";

/**
 * Friendly schedule picker that emits a standard 5-field cron string.
 * Users pick frequency + time (+ weekday / day-of-month); Custom raw-cron
 * stays as an advanced escape hatch.
 */

export type Frequency =
  | "every5"
  | "every15"
  | "hourly"
  | "daily"
  | "weekdays"
  | "weekly"
  | "monthly"
  | "custom";

const DOW_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Parse "HH:MM" → [minute, hour] as strings, defaulting to 09:00. */
function parseTime(time: string): [string, string] {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!m) return ["0", "9"];
  const hour = Math.min(23, Math.max(0, parseInt(m[1], 10)));
  const min = Math.min(59, Math.max(0, parseInt(m[2], 10)));
  return [String(min), String(hour)];
}

export function buildCron(opts: {
  frequency: Frequency;
  time: string;
  weekdays: number[];
  dayOfMonth: number;
  customCron: string;
}): string {
  const { frequency, time, weekdays, dayOfMonth, customCron } = opts;
  if (frequency === "custom") return customCron.trim();
  if (frequency === "every5") return "*/5 * * * *";
  if (frequency === "every15") return "*/15 * * * *";
  const [min, hour] = parseTime(time);
  switch (frequency) {
    case "hourly":   return `${min} * * * *`;
    case "daily":    return `${min} ${hour} * * *`;
    case "weekdays": return `${min} ${hour} * * 1-5`;
    case "weekly": {
      const days = weekdays.length ? [...weekdays].sort((a, b) => a - b).join(",") : "*";
      return `${min} ${hour} * * ${days}`;
    }
    case "monthly":  return `${min} ${hour} ${Math.min(31, Math.max(1, dayOfMonth))} * *`;
    default:         return `${min} ${hour} * * *`;
  }
}

/** Best-effort: derive friendly controls from an existing cron string (for edit). */
export function parseCron(expr: string): {
  frequency: Frequency;
  time: string;
  weekdays: number[];
  dayOfMonth: number;
} {
  const parts = expr.trim().split(/\s+/);
  const fallback = { frequency: "custom" as Frequency, time: "09:00", weekdays: [] as number[], dayOfMonth: 1 };
  if (parts.length !== 5) return fallback;
  const [min, hour, dom, mon, dow] = parts;
  if (mon !== "*") return fallback;

  // Interval: */N * * * *
  if (hour === "*" && dom === "*" && dow === "*") {
    if (min === "*/5") {
      return { frequency: "every5", time: "09:00", weekdays: [], dayOfMonth: 1 };
    }
    if (min === "*/15") {
      return { frequency: "every15", time: "09:00", weekdays: [], dayOfMonth: 1 };
    }
  }

  // Hourly: M * * * *
  if (/^\d{1,2}$/.test(min) && hour === "*" && dom === "*" && dow === "*") {
    return {
      frequency: "hourly",
      time: `00:${min.padStart(2, "0")}`,
      weekdays: [],
      dayOfMonth: 1,
    };
  }

  // Only map cleanly when minute/hour are simple numbers.
  if (!/^\d{1,2}$/.test(min) || !/^\d{1,2}$/.test(hour)) return fallback;
  const time = `${hour.padStart(2, "0")}:${min.padStart(2, "0")}`;

  if (dom === "*" && dow === "*") return { frequency: "daily", time, weekdays: [], dayOfMonth: 1 };
  if (dom === "*" && dow === "1-5") return { frequency: "weekdays", time, weekdays: [], dayOfMonth: 1 };
  if (dom === "*" && /^(\d)(,\d)*$/.test(dow)) {
    return { frequency: "weekly", time, weekdays: dow.split(",").map(Number), dayOfMonth: 1 };
  }
  if (/^\d{1,2}$/.test(dom) && dow === "*") {
    return { frequency: "monthly", time, weekdays: [], dayOfMonth: parseInt(dom, 10) };
  }
  return fallback;
}

export function describeCron(expr: string): string {
  try {
    return cronstrue.toString(expr, { verbose: false, use24HourTimeFormat: false });
  } catch {
    return "Enter a valid cron expression";
  }
}

const FREQ_OPTIONS: { value: Frequency; label: string }[] = [
  { value: "every5", label: "Every 5 min" },
  { value: "every15", label: "Every 15 min" },
  { value: "hourly", label: "Every hour" },
  { value: "daily", label: "Every day" },
  { value: "weekdays", label: "Weekdays" },
  { value: "weekly", label: "Specific days" },
  { value: "monthly", label: "Monthly" },
  { value: "custom", label: "Custom" },
];

export interface ScheduleState {
  frequency: Frequency;
  time: string;
  weekdays: number[];
  dayOfMonth: number;
  customCron: string;
}

const fieldCls =
  "bg-bg2 border border-bg4 rounded-xl px-3 py-2.5 text-text text-[13.5px] outline-none transition-all duration-200 focus:border-indigo-600";

function chipStyle(active: boolean): CSSProperties {
  return {
    background: active ? "rgba(31,122,58,0.12)" : "var(--color-bg3)",
    borderColor: active ? "var(--color-primary)" : "var(--color-bg4)",
    color: active ? "var(--color-primary)" : "var(--color-text2)",
  };
}

export default function ScheduleBuilder({
  state,
  onChange,
}: {
  state: ScheduleState;
  onChange: (next: ScheduleState) => void;
}) {
  const cron = useMemo(() => buildCron(state), [state]);
  const set = (patch: Partial<ScheduleState>) => onChange({ ...state, ...patch });

  const toggleDay = (d: number) =>
    set({ weekdays: state.weekdays.includes(d) ? state.weekdays.filter((x) => x !== d) : [...state.weekdays, d] });

  const intervalOnly =
    state.frequency === "every5" ||
    state.frequency === "every15" ||
    state.frequency === "custom";
  const needsTime = !intervalOnly && state.frequency !== "hourly";
  const needsMinute = state.frequency === "hourly";

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap gap-2">
        {FREQ_OPTIONS.map((o) => {
          const active = state.frequency === o.value;
          return (
            <button
              key={o.value}
              type="button"
              onClick={() => set({ frequency: o.value })}
              className="px-3 py-1.5 rounded-lg text-[12.5px] font-semibold border cursor-pointer transition-colors"
              style={chipStyle(active)}
            >
              {o.label}
            </button>
          );
        })}
      </div>

      {needsTime && (
        <div className="flex items-center gap-2">
          <span className="text-[12.5px] text-text3 shrink-0">At</span>
          <input
            type="time"
            className={fieldCls}
            style={{ width: 140 }}
            value={state.time}
            onChange={(e) => set({ time: e.target.value })}
          />
          <span className="text-[12.5px] text-text3">IST</span>
        </div>
      )}

      {needsMinute && (
        <div className="flex items-center gap-2">
          <span className="text-[12.5px] text-text3 shrink-0">At minute</span>
          <input
            type="number"
            min={0}
            max={59}
            className={fieldCls}
            style={{ width: 90 }}
            value={parseInt(parseTime(state.time)[0], 10)}
            onChange={(e) => {
              const m = Math.min(59, Math.max(0, parseInt(e.target.value || "0", 10)));
              set({ time: `00:${String(m).padStart(2, "0")}` });
            }}
          />
          <span className="text-[12.5px] text-text3">past each hour · IST</span>
        </div>
      )}

      {state.frequency === "weekly" && (
        <div className="flex flex-wrap gap-1.5">
          {DOW_LABELS.map((label, d) => {
            const active = state.weekdays.includes(d);
            return (
              <button
                key={d}
                type="button"
                onClick={() => toggleDay(d)}
                className="px-2.5 py-1.5 rounded-lg text-[12px] font-semibold border transition-all"
                style={chipStyle(active)}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}

      {state.frequency === "monthly" && (
        <div className="flex items-center gap-2">
          <span className="text-[12.5px] text-text3">On day</span>
          <input
            type="number"
            min={1}
            max={31}
            className={fieldCls}
            style={{ width: 90 }}
            value={state.dayOfMonth}
            onChange={(e) => set({ dayOfMonth: Math.min(31, Math.max(1, parseInt(e.target.value || "1", 10))) })}
          />
          <span className="text-[12.5px] text-text3">of each month</span>
        </div>
      )}

      {state.frequency === "custom" && (
        <input
          className={`${fieldCls} w-full font-mono placeholder:text-text3`}
          placeholder="0 9 * * 1-5"
          value={state.customCron}
          onChange={(e) => set({ customCron: e.target.value })}
        />
      )}

      {/* Live preview — times are India Standard Time (same as the runner). */}
      <p className="text-[11.5px]" style={{ color: "var(--color-text3)" }}>
        {state.frequency === "weekly" && state.weekdays.length === 0
          ? "Pick at least one day."
          : state.frequency === "custom" && !state.customCron.trim()
            ? "Pick a schedule above, or enter a cron expression."
            : <>Runs: <span className="font-medium text-text2">{describeCron(cron)}</span> <span className="text-text3">IST</span> <span className="font-mono text-text3">({cron})</span></>}
      </p>
    </div>
  );
}
