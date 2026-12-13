import { z } from "zod";

export const ClassLevel = z.enum(["JSS1", "JSS2", "JSS3", "SS1", "SS2", "SS3"]);
export const Gender = z.enum(["male", "female"]);

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "expected YYYY-MM-DD");

export const CreateTermInput = z
  .object({
    schoolId: z.string().min(1),
    session: z.string().regex(/^\d{4}\/\d{4}$/, "e.g. 2026/2027"),
    term: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    startDate: isoDate,
    endDate: isoDate,
  })
  .refine((t) => t.startDate < t.endDate, {
    message: "End date must be after start date",
    path: ["endDate"],
  });

// "2026/2027", term 1 → "2026-27-T1"
export const termIdFor = (session: string, term: number) =>
  `${session.slice(0, 4)}-${session.slice(7, 9)}-T${term}`;

export const CreateClassInput = z.object({
  schoolId: z.string().min(1),
  termId: z.string().min(1),
  level: ClassLevel,
  arm: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{1,10}$/, "e.g. A, B, GOLD"),
  formTeacherUid: z.string().nullable(),
});

export const CreateSubjectInput = z.object({
  schoolId: z.string().min(1),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_]{2,12}$/, "e.g. MATH"),
  name: z.string().trim().min(2),
});

export const NewStudent = z.object({
  lastName: z.string().trim().min(1),
  firstName: z.string().trim().min(1),
  otherNames: z.string().trim().nullable().default(null),
  gender: Gender.nullable(),
  admissionNo: z.string().trim().min(1).nullable(),
});
export type NewStudent = z.infer<typeof NewStudent>;

export const AddStudentsInput = z.object({
  schoolId: z.string().min(1),
  classId: z.string().min(1),
  students: z.array(NewStudent).min(1).max(200),
});

// One pasted line → a student. Format: Surname, First name, Gender, Admission no.
// Gender and admission number are optional.
export function parseStudentLine(line: string): NewStudent | null {
  const parts = line.split(",").map((p) => p.trim());
  if (!parts[0] || !parts[1]) return null;
  const g = (parts[2] ?? "").toLowerCase();
  return {
    lastName: parts[0],
    firstName: parts[1],
    otherNames: null,
    gender: g.startsWith("m") ? "male" : g.startsWith("f") ? "female" : null,
    admissionNo: parts[3] || null,
  };
}