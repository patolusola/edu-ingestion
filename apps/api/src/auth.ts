import { initializeApp } from "firebase-admin/app";
import { getAuth, type DecodedIdToken } from "firebase-admin/auth";
import { createMiddleware } from "hono/factory";
import { requireEnv } from "./env";

// Verifying sign-ins only needs the project ID, no service account key.
initializeApp({ projectId: requireEnv("FIREBASE_PROJECT_ID") });

export type AuthVars = { Variables: { user: DecodedIdToken } };

export const requireUser = createMiddleware<AuthVars>(async (c, next) => {
  const header = c.req.header("Authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return c.json({ error: "Not signed in" }, 401);

  try {
    c.set("user", await getAuth().verifyIdToken(token));
  } catch {
    return c.json({ error: "Invalid or expired sign-in" }, 401);
  }
  await next();
});