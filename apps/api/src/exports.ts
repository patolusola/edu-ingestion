import "./firebaseAdmin";
import { getFirestore, type DocumentData } from "firebase-admin/firestore";
import { REFERENCE_ENTITIES, SCHEMA_VERSION, paths, toJsonl, type ReferenceEntity } from "@edu/shared";
import { createStorage } from "./storage";
import { lagosDate } from "./dates";
import { randomCode } from "./ids";

const db = getFirestore();
const storage = createStorage();

const COLLECTION: Record<ReferenceEntity, string> = {
  terms: "terms",
  subjects: "subjects",
  classes: "classes",
  students: "students",
  enrollments: "enrollments",
  class_subjects: "classSubjects",
};

// Firestore fields (camelCase) → contract fields (snake_case), per entity.
const TO_RECORD: Record<ReferenceEntity, (d: DocumentData) => Record<string, unknown>> = {
  terms: (d) => ({
    record_id: d.termId, term_id: d.termId, session: d.session, term: d.term,
    start_date: d.startDate, end_date: d.endDate, closure_days: d.closureDays ?? [],
  }),
  subjects: (d) => ({ record_id: d.subjectId, subject_id: d.subjectId, name: d.name }),
  classes: (d) => ({
    record_id: d.classId, class_id: d.classId, term_id: d.termId, name: d.name,
    level: d.level, arm: d.arm, form_teacher_id: d.formTeacherUid ?? null,
  }),
  students: (d) => ({
    record_id: d.studentId, student_id: d.studentId, last_name: d.lastName,
    first_name: d.firstName, other_names: d.otherNames ?? null, gender: d.gender ?? null,
    admission_no: d.admissionNo ?? null, status: d.status,
  }),
  enrollments: (d) => ({
    record_id: `${d.termId}_${d.studentId}`, student_id: d.studentId,
    class_id: d.classId, term_id: d.termId,
  }),
  class_subjects: (d) => ({
    record_id: d.classSubjectId, class_subject_id: d.classSubjectId, class_id: d.classId,
    subject_id: d.subjectId, term_id: d.termId, teacher_id: d.teacherUid,
  }),
};

// Write one JSONL file of records to the landing bucket. Returns its path.
export async function exportReference(schoolId: string, entity: ReferenceEntity, docs: DocumentData[]) {
  if (docs.length === 0) return null;
  const exportedAt = new Date().toISOString();
  const records = docs.map((d) => ({
    schema_version: SCHEMA_VERSION,
    school_id: schoolId,
    exported_at: exportedAt,
    ...TO_RECORD[entity](d),
  }));
  const path = paths.reference(entity, lagosDate(), `${schoolId}-${randomCode(8)}`);
  await storage.putObject("landing", path, toJsonl(records), "application/x-ndjson");
  return path;
}

// Export after a change without failing the request; a full export can repair gaps.
export async function safeExport(schoolId: string, entity: ReferenceEntity, docs: DocumentData[]) {
  try {
    await exportReference(schoolId, entity, docs);
    return true;
  } catch (err) {
    console.error(`Export of ${entity} for ${schoolId} failed`, err);
    return false;
  }
}

// Export the current state of every roster entity for a school.
export async function exportAllReference(schoolId: string) {
  const files: string[] = [];
  for (const entity of REFERENCE_ENTITIES) {
    const snap = await db.collection(`schools/${schoolId}/${COLLECTION[entity]}`).get();
    const path = await exportReference(schoolId, entity, snap.docs.map((d) => d.data()));
    if (path) files.push(path);
  }
  return files;
}