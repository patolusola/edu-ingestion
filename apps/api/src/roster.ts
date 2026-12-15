import "./firebaseAdmin";
import { Hono } from "hono";
import { z } from "zod";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import {
  AddClosureInput,
  AddStudentsInput,
  AssignSubjectTeacherInput,
  CreateClassInput,
  CreateSubjectInput,
  CreateTermInput,
  termIdFor,
} from "@edu/shared";
import { canActForSchool, requireRole, requireUser, type AuthVars } from "./auth";
import { exportAllReference, safeExport } from "./exports";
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
  const record = { ...t, termId, closureDays: [] };
  try {
    await db.doc(`schools/${t.schoolId}/terms/${termId}`).create({
      ...record,
      createdAt: FieldValue.serverTimestamp(),
    });
  } catch (err) {
    if (isAlreadyExists(err)) return c.json({ error: `${termId} already exists` }, 409);
    throw err;
  }
  const exported = await safeExport(t.schoolId, "terms", [record]);
  return c.json({ termId, exported }, 201);
});

// Add a subject, e.g. MATH / Mathematics
roster.post("/subjects", async (c) => {
  const p = await parseBody(c, CreateSubjectInput);
  if (!p.ok) return p.res;
  const s = p.data;
  if (!canActForSchool(c.get("user"), s.schoolId)) return c.json(NOT_YOURS, 403);

  const record = { ...s, subjectId: s.code };
  try {
    await db.doc(`schools/${s.schoolId}/subjects/${s.code}`).create({
      ...record,
      createdAt: FieldValue.serverTimestamp(),
    });
  } catch (err) {
    if (isAlreadyExists(err)) return c.json({ error: `${s.code} already exists` }, 409);
    throw err;
  }
  const exported = await safeExport(s.schoolId, "subjects", [record]);
  return c.json({ subjectId: s.code, exported }, 201);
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
  const record = { ...k, classId, name };
  await db.doc(`schools/${k.schoolId}/classes/${classId}`).set({
    ...record,
    createdAt: FieldValue.serverTimestamp(),
  });
  const exported = await safeExport(k.schoolId, "classes", [record]);
  return c.json({ classId, name, exported }, 201);
});

// Assign (or reassign) the teacher of a subject in a class
roster.post("/class-subjects", async (c) => {
  const p = await parseBody(c, AssignSubjectTeacherInput);
  if (!p.ok) return p.res;
  const a = p.data;
  if (!canActForSchool(c.get("user"), a.schoolId)) return c.json(NOT_YOURS, 403);

  const [cls, subject, teacher] = await Promise.all([
    db.doc(`schools/${a.schoolId}/classes/${a.classId}`).get(),
    db.doc(`schools/${a.schoolId}/subjects/${a.subjectId}`).get(),
    db.doc(`schools/${a.schoolId}/users/${a.teacherUid}`).get(),
  ]);
  if (!cls.exists) return c.json({ error: "Class not found" }, 404);
  if (!subject.exists) return c.json({ error: "Subject not found" }, 404);
  if (!teacher.exists) return c.json({ error: "Teacher is not staff at this school" }, 400);

  const classSubjectId = `${a.classId}_${a.subjectId}`;
  const record = { ...a, classSubjectId, termId: cls.get("termId") as string };
  await db.doc(`schools/${a.schoolId}/classSubjects/${classSubjectId}`).set({
    ...record,
    updatedAt: FieldValue.serverTimestamp(),
  });
  const exported = await safeExport(a.schoolId, "class_subjects", [record]);
  return c.json({ classSubjectId, exported });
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
  const studentRecords = [];
  const enrollmentRecords = [];

  for (const s of students) {
    const studentId = `STU-${randomCode(8)}`;
    const student = { ...s, studentId, schoolId, status: "active" };
    // Names are copied onto the enrollment so a class list loads in one read.
    const enrollment = {
      studentId, classId, termId, schoolId,
      lastName: s.lastName, firstName: s.firstName,
      gender: s.gender, admissionNo: s.admissionNo,
    };
    batch.set(db.doc(`schools/${schoolId}/students/${studentId}`), {
      ...student, createdAt: now, createdBy: me.uid,
    });
    batch.set(db.doc(`schools/${schoolId}/enrollments/${termId}_${studentId}`), {
      ...enrollment, createdAt: now,
    });
    studentRecords.push(student);
    enrollmentRecords.push(enrollment);
  }
  await batch.commit();

  const results = await Promise.all([
    safeExport(schoolId, "students", studentRecords),
    safeExport(schoolId, "enrollments", enrollmentRecords),
  ]);
  return c.json({ created: students.length, exported: results.every(Boolean) }, 201);
});

// Mark a whole-school closure day (holiday, strike) so registers aren't expected.
roster.post("/closures", async (c) => {
  const p = await parseBody(c, AddClosureInput);
  if (!p.ok) return p.res;
  const a = p.data;
  if (!canActForSchool(c.get("user"), a.schoolId)) return c.json(NOT_YOURS, 403);

  const ref = db.doc(`schools/${a.schoolId}/terms/${a.termId}`);
  const term = await ref.get();
  if (!term.exists) return c.json({ error: "Term not found" }, 404);
  if (a.date < term.get("startDate") || a.date > term.get("endDate")) {
    return c.json({ error: "That date is outside this term" }, 400);
  }

  const existing = (term.get("closureDays") ?? []) as { date: string; reason: string }[];
  const closureDays = [...existing.filter((d) => d.date !== a.date), { date: a.date, reason: a.reason }]
    .sort((x, y) => x.date.localeCompare(y.date));

  await ref.update({ closureDays });
  const exported = await safeExport(a.schoolId, "terms", [{ ...term.data(), closureDays }]);
  return c.json({ closureDays, exported });
});

// Export the full current roster for a school (backfill or repair)
const ExportInput = z.object({ schoolId: z.string().min(1) });

roster.post("/export", async (c) => {
  const p = await parseBody(c, ExportInput);
  if (!p.ok) return p.res;
  if (!canActForSchool(c.get("user"), p.data.schoolId)) return c.json(NOT_YOURS, 403);

  const files = await exportAllReference(p.data.schoolId);
  return c.json({ files });
});