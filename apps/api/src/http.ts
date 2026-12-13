import type { Context } from "hono";
import type { z } from "zod";

export type Parsed<T> = { ok: true; data: T } | { ok: false; res: Response };

// Validate a JSON request body against a shared schema.
export async function parseBody<T>(c: Context, schema: z.ZodType<T>): Promise<Parsed<T>> {
  const result = schema.safeParse(await c.req.json().catch(() => null));
  if (result.success) return { ok: true, data: result.data };
  return {
    ok: false,
    res: c.json({ error: "Invalid request", issues: result.error.issues }, 400),
  };
}

// Firestore's "document already exists" error.
export const isAlreadyExists = (err: unknown) => (err as { code?: number }).code === 6;