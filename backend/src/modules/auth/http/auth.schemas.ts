import { z } from "zod";
import { EMAIL_RE, lowerText, rawText, text } from "@/shared/http/input";

export const loginSchema = z
  .object({ email: lowerText(), password: rawText() })
  .refine((b) => b.email && b.password, { message: "Email and password are required." });

export const signupSchema = z
  .object({ name: text(), email: lowerText(), password: rawText() })
  .superRefine((b, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, message });
    if (!b.name || !b.email || !b.password) return fail("All fields are required.");
    if (!EMAIL_RE.test(b.email)) return fail("Enter a valid email address.");
    if (b.password.length < 8) return fail("Password must be at least 8 characters.");
  });

export const changePasswordSchema = z.object({
  currentPassword: rawText(),
  newPassword: z.string({ message: "The new password must be at least 8 characters." })
    .min(8, "The new password must be at least 8 characters."),
});

export const renameSchema = z.object({ name: rawText() });

export const requestAccessSchema = z
  .object({
    name: text(),
    email: lowerText(),
    phone: z.unknown(),
    businessPhone: z.unknown(),
    businessName: text(),
    businessWebsite: text(),
    businessServices: text(),
    docLink: text(),
    customPrompt: text(),
  })
  .superRefine((b, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, message });
    if (!b.name || !b.email) return fail("Name and work email are required.");
    if (!EMAIL_RE.test(b.email)) return fail("Enter a valid email address.");
  })
  .transform(({ businessPhone, ...b }) => ({ ...b, phone: String(b.phone ?? businessPhone ?? "").trim() }));
