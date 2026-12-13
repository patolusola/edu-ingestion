import "./firebaseAdmin";
import { getAuth, type DecodedIdToken } from "firebase-admin/auth";
import { createMiddleware } from "hono/factory";
import { Role } from "@edu/shared";

export type AuthUser = DecodedIdToken & { role?: Role; schoolId?: string | null };
export type AuthVars = { Variables: { user: AuthUser } };

// Every protected request must carry a valid Firebase sign-in token.
export const requireUser = createMiddleware<AuthVars>(async (c, next) => {
  const header = c.req.header("Authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return c.json({ error: "Not signed in" }, 401);

  try {
    c.set("user", (await getAuth().verifyIdToken(token)) as AuthUser);
  } catch {
    return c.json({ error: "Invalid or expired sign-in" }, 401);
  }
  await next();
});

// Use after requireUser to allow only certain roles.
export const requireRole = (...allowed: Role[]) =>
  createMiddleware<AuthVars>(async (c, next) => {
    const role = c.get("user").role;
    if (!role || !allowed.includes(role)) return c.json({ error: "Not allowed" }, 403);
    await next();
  });

// Platform admins can act for any school; everyone else only for their own.
export function canActForSchool(user: AuthUser, schoolId: string): boolean {
  return user.role === "platform_admin" || user.schoolId === schoolId;
}