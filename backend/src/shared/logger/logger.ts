/** Minimal structured logger. Swap the body for pino/winston later without touching callers. */
type Level = "debug" | "info" | "warn" | "error";

function write(level: Level, message: string, meta?: unknown) {
  const line = `${new Date().toISOString()} ${level.toUpperCase().padEnd(5)} ${message}`;
  const out = level === "error" ? console.error : level === "warn" ? console.warn : console.log;
  if (meta === undefined) out(line);
  else out(line, meta);
}

export const logger = {
  debug: (msg: string, meta?: unknown) => { if (process.env.NODE_ENV !== "production") write("debug", msg, meta); },
  info: (msg: string, meta?: unknown) => write("info", msg, meta),
  warn: (msg: string, meta?: unknown) => write("warn", msg, meta),
  error: (msg: string, meta?: unknown) => write("error", msg, meta),
};
