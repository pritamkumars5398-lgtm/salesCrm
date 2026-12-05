import { z } from "zod";

/** Any value → trimmed string ("" for null/undefined), the way the old routes read body fields. */
export const text = () => z.preprocess((v) => String(v ?? "").trim(), z.string());

/** Like `text()` but lower-cased, for emails. */
export const lowerText = () => z.preprocess((v) => String(v ?? "").trim().toLowerCase(), z.string());

/** Any value → string, untrimmed (passwords). */
export const rawText = () => z.preprocess((v) => String(v ?? ""), z.string());

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
