import type { ZodType, ZodTypeDef } from "zod";
import { BadRequestError } from "@/shared/errors/app-error";

/**
 * Parse untrusted input with a zod schema. On failure, the first issue's message
 * becomes a 400, so schemas should carry user-facing messages.
 */
export function parseInput<Out, In = unknown>(schema: ZodType<Out, ZodTypeDef, In>, input: unknown): Out {
  const result = schema.safeParse(input ?? {});
  if (!result.success) throw new BadRequestError(result.error.issues[0]?.message ?? "Invalid request.");
  return result.data;
}
