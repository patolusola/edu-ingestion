// Reference (roster) exports: one JSONL file per change, in
// landing/reference/<entity>/date=<yyyy-mm-dd>/<export_id>.jsonl
//
// Every record has: schema_version, school_id, exported_at (ISO, UTC), record_id.
// A record can appear in many files over time; the latest exported_at for a
// record_id is its current state.

export const REFERENCE_ENTITIES = [
  "terms",
  "subjects",
  "classes",
  "students",
  "enrollments",
  "class_subjects",
] as const;

export type ReferenceEntity = (typeof REFERENCE_ENTITIES)[number];