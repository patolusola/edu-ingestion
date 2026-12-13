import "./firebaseAdmin";
import { Hono } from "hono";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import {
  AddStudentsInput,
  CreateClassInput,
  CreateSubjectInput,
  CreateTermInput,
  termIdFor,
} from "@edu/shared";
import { canActForSchool, requireRole, requireUser, type AuthVars } from "./auth";
import { isAlreadyExists, parseBody } from "./http";
import { randomCode } from "./ids";

const db = getFirestore();
const NOT_YOURS = { error: "You can only manage your own school" };

export const roster = new Hono<AuthVars>();
roster.use("*", requireUser, requireRole("school_admin", "platform_admin"));

// Add a term, e.g. 2026/2027 Term 1
roster.post("/terms", async (c) => {
  const p = await parseBody(c, CreateTermInput);
  if (!p.ok) return p.res;
  const t = p.data;
  if (!canActForSchool(c.get("user"), t.schoolId)) return c.json(NOT_YOURS, 403);

  const termId = termIdFor(t.session, t.term);
  try {
    await db.doc(`schools/${t.schoolId}/terms/${termId}`).create({
      ...t,
      termId,
      closureDays: [],
      createdAt: FieldValue.serverTimestamp(),
    });
  } catch (err) {
    if (isAlreadyExists(err)) return c.json({ error: `${termId} already exists` }, 409);
    throw err;
  }
  return c.json({ termId }, 201);
});

// Add a subject, e.g. MATH / Mathematics
roster.post("/subjects", async (c) => {
  const p = await parseBody(c, CreateSubjectInput);
  if (!p.ok) return p.res;
  const s = p.data;
  if (!canActForSchool(c.get("user"), s.schoolId)) return c.json(NOT_YOURS, 403);

  try {
    await db.doc(`schools/${s.schoolId}/subjects/${s.code}`).create({
      ...s,
      subjectId: s.code,
      createdAt: FieldValue.serverTimestamp(),
    });
  } catch (err) {
    if (isAlreadyExists(err)) return c.json({ error: `${s.code} already exists` }, 409);
    throw err;
  }
  return c.json({ subjectId: s.code }, 201);
});

// Add a class for a term, e.g. JSS2A, with an optional form teacher
roster.post("/classes", async (c) => {
  const p = await parseBody(c, CreateClassInput);
  if (!p.ok) return p.res;
  const k = p.data;
  if (!canActForSchool(c.get("user"), k.schoolId)) return c.json(NOT_YOURS, 403);

  const term = await db.doc(`schools/${k.schoolId}/terms/${k.termId}`).get();
  if (!term.exists) return c.json({ error: "Term not found" }, 404);

  if (k.formTeacherUid) {
    const teacher = await db.doc(`schools/${k.schoolId}/users/${k.formTeacherUid}`).get();
    if (!teacher.exists) return c.json({ error: "Form teacher is not staff at this school" }, 400);
  }

  const name = `${k.level}${k.arm}`;
  const existing = await db
    .collection(`schools/${k.schoolId}/classes`)
    .where("termId", "==", k.termId)
    .where("name", "==", name)
    .limit(1)
    .get();
  if (!existing.empty) return c.json({ error: `${name} already exists this term` }, 409);

  const classId = `CLS-${randomCode(6)}`;
  await db.doc(`schools/${k.schoolId}/classes/${classId}`).set({
    ...k,
    classId,
    name,
    createdAt: FieldValue.serverTimestamp(),
  });
  return c.json({ classId, name }, 201);
});

// Add new students to a class: creates each student and their enrollment for the term
roster.post("/students", async (c) => {
  const p = await parseBody(c, AddStudentsInput);
  if (!p.ok) return p.res;
  const { schoolId, classId, students } = p.data;
  const me = c.get("user");
  if (!canActForSchool(me, schoolId)) return c.json(NOT_YOURS, 403);

  const cls = await db.doc(`schools/${schoolId}/classes/${classId}`).get();
  if (!cls.exists) return c.json({ error: "Class not found" }, 404);
  const termId = cls.get("termId") as string;

  // Admission numbers must be unique within the school.
  const admissionNos = students.flatMap((s) => (s.admissionNo ? [s.admissionNo] : []));
  if (new Set(admissionNos).size !== admissionNos.length) {
    return c.json({ error: "The same admission number appears twice in this list" }, 400);
  }
  for (let i = 0; i < admissionNos.length; i += 30) {
    const found = await db
      .collection(`schools/${schoolId}/students`)
      .where("admissionNo", "in", admissionNos.slice(i, i + 30))
      .get();
    if (!found.empty) {
      return c.json(
        {
          error: "Some admission numbers are already in use",
          admissionNos: found.docs.map((d) => d.get("admissionNo")),
        },
        409,
      );
    }
  }

  const batch = db.batch();
  const now = FieldValue.serverTimestamp();
  for (const s of students) {
    const studentId = `STU-${randomCode(8)}`;
    batch.set(db.doc(`schools/${schoolId}/students/${studentId}`), {
      ...s,
      studentId,
      schoolId,
      status: "active",
      createdAt: now,
      createdBy: me.uid,
    });
    // Names are copied onto the enrollment so a class list loads in one read.
    batch.set(db.doc(`schools/${schoolId}/enrollments/${termId}_${studentId}`), {
      studentId,
      classId,
      termId,
      schoolId,
      lastName: s.lastName,
      firstName: s.firstName,
      gender: s.gender,
      admissionNo: s.admissionNo,
      createdAt: now,
    });
  }
  await batch.commit();
  return c.json({ created: students.length }, 201);
});