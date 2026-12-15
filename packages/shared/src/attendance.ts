import type { z } from "zod";
import { AttendanceRecord, Mark, Period, SCHEMA_VERSION, SessionStatus } from "./contract";

export type MarkValue = z.infer<typeof Mark>;
export type PeriodValue = z.infer<typeof Period>;
export type SessionStatusValue = z.infer<typeof SessionStatus>;

// One register as saved in Firestore: schools/{schoolId}/attendance/{submissionId}.
// Never edited: a correction is a new document whose `supersedes` names this one.
export type AttendanceSubmission = {
  submissionId: string;
  schoolId: string;
  classId: string;
  termId: string;
  date: string; // YYYY-MM-DD, Lagos
  period: PeriodValue;
  status: SessionStatusValue;
  marks: Record<string, MarkValue>; // studentId → mark; empty unless taken
  enteredBy: string;
  confirmedAt: string; // ISO UTC, when the teacher tapped Confirm (may be offline)
  supersedes: string | null;
  source: "manual" | "photo";
  imagePaths: string[];
  exportStatus: "pending" | "exported" | "rejected";
};

// Turn one register into contract records (one per student, or one for the
// session if the register was not taken / school closed). Throws if anything
// breaks the contract.
export function attendanceRecords(sub: AttendanceSubmission): AttendanceRecord[] {
  const base = {
    schema_version: SCHEMA_VERSION,
    submission_id: sub.submissionId,
    supersedes: sub.supersedes,
    school_id: sub.schoolId,
    entered_by: sub.enteredBy,
    confirmed_at: sub.confirmedAt,
    source: sub.source,
    image_paths: sub.imagePaths,
    term_id: sub.termId,
    class_id: sub.classId,
    date: sub.date,
    period: sub.period,
    session_status: sub.status,
    confidence: null,
    corrected_by_teacher: false,
  };

  if (sub.status !== "taken") {
    return [AttendanceRecord.parse({ ...base, record_id: `${sub.submissionId}_session`, student_id: null, mark: null })];
  }

  const entries = Object.entries(sub.marks);
  if (entries.length === 0) throw new Error("A taken register must include students");
  return entries.map(([studentId, mark]) =>
    AttendanceRecord.parse({ ...base, record_id: `${sub.submissionId}_${studentId}`, student_id: studentId, mark }),
  );
}