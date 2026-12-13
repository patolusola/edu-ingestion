import "./firebaseAdmin";
import { randomInt } from "node:crypto";
import { Hono } from "hono";
import { z } from "zod";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { Role, type UserClaims } from "@edu/shared";
import { canActForSchool, requireRole, requireUser, type AuthVars } from "./auth";

const db = getFirestore();
export const admin = new Hono<AuthVars>();
admin.use("*", requireUser);

// Readable IDs without look-alike characters (no 0/O, 1/I).
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const randomCode = (length: number) =>
  Array.from({ length }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

const CreateSchool = z.object({
  name: z.string().trim().min(2),
  lga: z.string().trim().min(2),
  state: z.string().trim().min(2),
});

// Platform admin creates a school.
admin.post("/schools", requireRole("platform_admin"), async (c) => {
  const parsed = CreateSchool.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Invalid request", issues: parsed.error.issues }, 400);

  const schoolId = `SCH-${randomCode(6)}`;
  await db.doc(`schools/${schoolId}`).create({
    ...parsed.data,
    schoolId,
    createdAt: FieldValue.serverTimestamp(),
    createdBy: c.get("user").uid,
  });
  return c.json({ schoolId }, 201);
});

const CreateUser = z.object({
  email: z.string().trim().toLowerCase().email(),
  displayName: z.string().trim().min(2),
  role: Role.exclude(["platform_admin"]),
  schoolId: z.string().min(1),
});

// Platform admin or school admin creates a staff account in a school.
admin.post("/users", requireRole("platform_admin", "school_admin"), async (c) => {
  const parsed = CreateUser.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Invalid request", issues: parsed.error.issues }, 400);
  const { email, displayName, role, schoolId } = parsed.data;
  const me = c.get("user");

  if (!canActForSchool(me, schoolId)) {
    return c.json({ error: "You can only add staff to your own school" }, 403);
  }
  const school = await db.doc(`schools/${schoolId}`).get();
  if (!school.exists) return c.json({ error: "School not found" }, 404);

  let uid: string;
  try {
    // No password: the person sets their own through the invite email.
    uid = (await getAuth().createUser({ email, displayName })).uid;
  } catch (err) {
    if ((err as { code?: string }).code === "auth/email-already-exists") {
      return c.json({ error: "An account with this email already exists" }, 409);
    }
    throw err;
  }

  const claims: UserClaims = { role, schoolId };
  await getAuth().setCustomUserClaims(uid, claims);
  await db.doc(`schools/${schoolId}/users/${uid}`).set({
    uid,
    email,
    displayName,
    role,
    schoolId,
    status: "invited",
    createdAt: FieldValue.serverTimestamp(),
    createdBy: me.uid,
  });
  return c.json({ uid }, 201);
});