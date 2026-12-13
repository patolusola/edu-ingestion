// Data contract v1.0: the JSONL records handed to data engineering.
// This file is the single source of truth. Change it, bump SCHEMA_VERSION
// (minor for an added field, major for a rename or removal), and tell the
// data engineer.

import { z } from "zod";

export const SCHEMA_VERSION = "1.1";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "expected YYYY-MM-DD");

export const Period = z.enum(["morning", "afternoon"]);
export const SessionStatus = z.enum(["taken", "not_taken", "school_closed"]);
export const Mark = z.enum(["present", "absent", "late"]);
export const Source = z.enum(["manual", "photo"]);
export const Confidence = z.enum(["high", "medium", "low"]);

// Fields on every record
const BaseRecord = z.object({
  schema_version: z.literal(SCHEMA_VERSION),
  record_id: z.string().min(1),
  submission_id: z.string().min(1),
  supersedes: z.string().nullable(),
  school_id: z.string().min(1),
  entered_by: z.string().min(1),
  confirmed_at: z.string().datetime(), // ISO 8601, UTC
  source: Source,
  image_paths: z.array(z.string()),
});

export const AttendanceRecord = BaseRecord.extend({
  term_id: z.string().min(1),
  class_id: z.string().min(1),
  date: isoDate, // school local date (Africa/Lagos)
  period: Period,
  session_status: SessionStatus,
  // null when session_status is not_taken or school_closed
  student_id: z.string().nullable(),
  mark: Mark.nullable(),
  confidence: Confidence.nullable(), // null for manual entry
  corrected_by_teacher: z.boolean(),
}).refine(
  (r) =>
    r.session_status === "taken"
      ? r.student_id !== null && r.mark !== null
      : r.student_id === null && r.mark === null,
  { message: "student_id and mark must be set only when the register was taken" },
);
export type AttendanceRecord = z.infer<typeof AttendanceRecord>;

export const ResultRecord = BaseRecord.extend({
  term_id: z.string().min(1),
  class_id: z.string().min(1),
  subject_id: z.string().min(1),
  assessment_id: z.string().min(1),
  assessment_type: z.string().min(1), // test, assignment, exam... comes from config
  assessment_date: isoDate,
  max_score: z.number().positive(),
  student_id: z.string().min(1),
  score: z.number().min(0),
  confidence: Confidence.nullable(),
  corrected_by_teacher: z.boolean(),
}).refine((r) => r.score <= r.max_score, {
  message: "score cannot be higher than max_score",
  path: ["score"],
});
export type ResultRecord = z.infer<typeof ResultRecord>;

// Turn validated records into JSONL text: one JSON object per line.
export function toJsonl(records: readonly object[]): string {
  return records.map((r) => JSON.stringify(r)).join("\n") + "\n";
}
