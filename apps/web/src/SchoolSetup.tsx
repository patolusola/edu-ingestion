import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { parseStudentLine, parseStudentTable, type NewStudent } from "@edu/shared";
import { db } from "./lib/firebase";
import { apiPost } from "./lib/api";
import { readRows } from "./lib/readSpreadsheet";
import { useCollection } from "./lib/useCollection";

type Term = { termId: string; session: string; term: number; closureDays?: { date: string; reason: string }[] };
type SchoolClass = { classId: string; termId: string; name: string; formTeacherUid: string | null };
type Subject = { subjectId: string; name: string };
type Staff = { uid: string; displayName: string; role: string };
type ClassSubject = { classSubjectId: string; classId: string; subjectId: string; teacherUid: string; termId: string };
type Enrollment = { studentId: string; lastName: string; firstName: string; gender: string | null; admissionNo: string | null };

const LEVELS = ["JSS1", "JSS2", "JSS3", "SS1", "SS2", "SS3"];
const formStyle = { display: "flex", flexWrap: "wrap" as const, gap: 8, alignItems: "center" };

// Run an API call and report the result in a message line.
async function save(action: () => Promise<unknown>, setMessage: (m: string) => void, success: string) {
  setMessage("Saving…");
  try {
    await action();
    setMessage(success);
    return true;
  } catch (err) {
    setMessage(err instanceof Error ? err.message : "Failed");
    return false;
  }
}

export function SchoolSetup({ schoolId }: { schoolId: string }) {
  const terms = useCollection<Term>(`schools/${schoolId}/terms`, "startDate").items;
  const [pickedTerm, setPickedTerm] = useState("");
  const termId = pickedTerm || terms.at(-1)?.termId || "";

  return (
    <section style={{ marginTop: 32 }}>
      <h2>School setup · {schoolId}</h2>
      <ExportButton schoolId={schoolId} />
      <TermsSection schoolId={schoolId} terms={terms} termId={termId} onPick={setPickedTerm} />
      <SubjectsSection schoolId={schoolId} />
      {termId ? (
        <>
          {terms.find((t) => t.termId === termId) && (
            <ClosuresSection schoolId={schoolId} term={terms.find((t) => t.termId === termId)!} />
          )}
          <ClassesSection schoolId={schoolId} termId={termId} />
          <SubjectTeachersSection schoolId={schoolId} termId={termId} />
          <StudentsSection schoolId={schoolId} termId={termId} />
        </>
      ) : (
        <p>Add a term first.</p>
      )}
    </section>
  );
}

function ExportButton({ schoolId }: { schoolId: string }) {
  const [message, setMessage] = useState("");

  async function run() {
    setMessage("Exporting…");
    try {
      const { files } = await apiPost<{ files: string[] }>("/roster/export", { schoolId });
      setMessage(`Exported ${files.length} files to the landing bucket`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Export failed");
    }
  }

  return (
    <p>
      <button onClick={run}>Export full roster</button> {message}
    </p>
  );
}

function TermsSection({ schoolId, terms, termId, onPick }: {
  schoolId: string; terms: Term[]; termId: string; onPick: (id: string) => void;
}) {
  const [form, setForm] = useState({ session: "2026/2027", term: "1", startDate: "", endDate: "" });
  const [message, setMessage] = useState("");

  async function add(e: FormEvent) {
    e.preventDefault();
    const body = { schoolId, ...form, term: Number(form.term) };
    if (await save(() => apiPost("/roster/terms", body), setMessage, "Term added")) {
      setForm({ ...form, startDate: "", endDate: "" });
    }
  }

  return (
    <div>
      <h3>Terms</h3>
      {terms.length > 0 && (
        <p>
          Working in:{" "}
          <select value={termId} onChange={(e) => onPick(e.target.value)}>
            {terms.map((t) => (
              <option key={t.termId} value={t.termId}>{t.session} · Term {t.term}</option>
            ))}
          </select>
        </p>
      )}
      <form onSubmit={add} style={formStyle}>
        <input placeholder="Session, e.g. 2026/2027" value={form.session} required
          onChange={(e) => setForm({ ...form, session: e.target.value })} />
        <select value={form.term} onChange={(e) => setForm({ ...form, term: e.target.value })}>
          <option value="1">Term 1</option>
          <option value="2">Term 2</option>
          <option value="3">Term 3</option>
        </select>
        <label>Start <input type="date" value={form.startDate} required
          onChange={(e) => setForm({ ...form, startDate: e.target.value })} /></label>
        <label>End <input type="date" value={form.endDate} required
          onChange={(e) => setForm({ ...form, endDate: e.target.value })} /></label>
        <button type="submit">Add term</button>
      </form>
      <p>{message}</p>
    </div>
  );
}

function SubjectsSection({ schoolId }: { schoolId: string }) {
  const subjects = useCollection<Subject>(`schools/${schoolId}/subjects`, "name").items;
  const [form, setForm] = useState({ code: "", name: "" });
  const [message, setMessage] = useState("");

  async function add(e: FormEvent) {
    e.preventDefault();
    if (await save(() => apiPost("/roster/subjects", { schoolId, ...form }), setMessage, "Subject added")) {
      setForm({ code: "", name: "" });
    }
  }

  return (
    <div>
      <h3>Subjects</h3>
      <p>{subjects.map((s) => `${s.name} (${s.subjectId})`).join(" · ") || "None yet"}</p>
      <form onSubmit={add} style={formStyle}>
        <input placeholder="Code, e.g. MATH" value={form.code} required
          onChange={(e) => setForm({ ...form, code: e.target.value })} />
        <input placeholder="Name, e.g. Mathematics" value={form.name} required
          onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <button type="submit">Add subject</button>
      </form>
      <p>{message}</p>
    </div>
  );
}

function ClassesSection({ schoolId, termId }: { schoolId: string; termId: string }) {
  const classes = useCollection<SchoolClass>(`schools/${schoolId}/classes`, "name")
    .items.filter((k) => k.termId === termId);
  const staff = useCollection<Staff>(`schools/${schoolId}/users`, "displayName").items;
  const teacherName = (uid: string | null) => staff.find((s) => s.uid === uid)?.displayName ?? "no form teacher";
  const [form, setForm] = useState({ level: "JSS1", arm: "", formTeacherUid: "" });
  const [message, setMessage] = useState("");

  async function add(e: FormEvent) {
    e.preventDefault();
    const body = { schoolId, termId, ...form, formTeacherUid: form.formTeacherUid || null };
    if (await save(() => apiPost("/roster/classes", body), setMessage, "Class added")) {
      setForm({ ...form, arm: "" });
    }
  }

  return (
    <div>
      <h3>Classes · {termId}</h3>
      <ul>
        {classes.map((k) => <li key={k.classId}>{k.name} · {teacherName(k.formTeacherUid)}</li>)}
      </ul>
      <form onSubmit={add} style={formStyle}>
        <select value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })}>
          {LEVELS.map((l) => <option key={l}>{l}</option>)}
        </select>
        <input placeholder="Arm, e.g. A" value={form.arm} required size={6}
          onChange={(e) => setForm({ ...form, arm: e.target.value })} />
        <select value={form.formTeacherUid} onChange={(e) => setForm({ ...form, formTeacherUid: e.target.value })}>
          <option value="">Form teacher (optional)</option>
          {staff.map((s) => <option key={s.uid} value={s.uid}>{s.displayName}</option>)}
        </select>
        <button type="submit">Add class</button>
      </form>
      <p>{message}</p>
    </div>
  );
}

function SubjectTeachersSection({ schoolId, termId }: { schoolId: string; termId: string }) {
  const classes = useCollection<SchoolClass>(`schools/${schoolId}/classes`, "name")
    .items.filter((k) => k.termId === termId);
  const subjects = useCollection<Subject>(`schools/${schoolId}/subjects`, "name").items;
  const staff = useCollection<Staff>(`schools/${schoolId}/users`, "displayName").items;
  const assignments = useCollection<ClassSubject>(`schools/${schoolId}/classSubjects`, "classSubjectId")
    .items.filter((a) => a.termId === termId);
  const [form, setForm] = useState({ classId: "", subjectId: "", teacherUid: "" });
  const [message, setMessage] = useState("");

  const className = (id: string) => classes.find((k) => k.classId === id)?.name ?? id;
  const subjectName = (id: string) => subjects.find((s) => s.subjectId === id)?.name ?? id;
  const staffName = (id: string) => staff.find((s) => s.uid === id)?.displayName ?? id;

  async function assign(e: FormEvent) {
    e.preventDefault();
    await save(() => apiPost("/roster/class-subjects", { schoolId, ...form }), setMessage, "Teacher assigned");
  }

  return (
    <div>
      <h3>Subject teachers</h3>
      <ul>
        {assignments
          .sort((a, b) => className(a.classId).localeCompare(className(b.classId)))
          .map((a) => (
            <li key={a.classSubjectId}>
              {className(a.classId)} · {subjectName(a.subjectId)} · {staffName(a.teacherUid)}
            </li>
          ))}
      </ul>
      <form onSubmit={assign} style={formStyle}>
        <select value={form.classId} required onChange={(e) => setForm({ ...form, classId: e.target.value })}>
          <option value="">Class</option>
          {classes.map((k) => <option key={k.classId} value={k.classId}>{k.name}</option>)}
        </select>
        <select value={form.subjectId} required onChange={(e) => setForm({ ...form, subjectId: e.target.value })}>
          <option value="">Subject</option>
          {subjects.map((s) => <option key={s.subjectId} value={s.subjectId}>{s.name}</option>)}
        </select>
        <select value={form.teacherUid} required onChange={(e) => setForm({ ...form, teacherUid: e.target.value })}>
          <option value="">Teacher</option>
          {staff.map((s) => <option key={s.uid} value={s.uid}>{s.displayName}</option>)}
        </select>
        <button type="submit">Assign</button>
      </form>
      <p>{message}</p>
    </div>
  );
}

function StudentsSection({ schoolId, termId }: { schoolId: string; termId: string }) {
  const classes = useCollection<SchoolClass>(`schools/${schoolId}/classes`, "name")
    .items.filter((k) => k.termId === termId);
  const [classId, setClassId] = useState("");
  const [text, setText] = useState("");
  const [message, setMessage] = useState("");
  const [enrolled, setEnrolled] = useState<Enrollment[]>([]);

  // Live class list for the chosen class.
  useEffect(() => {
    if (!classId) {
      setEnrolled([]);
      return;
    }
    return onSnapshot(
      query(collection(db, `schools/${schoolId}/enrollments`), where("classId", "==", classId)),
      (snap) =>
        setEnrolled(
          snap.docs.map((d) => d.data() as Enrollment).sort((a, b) => a.lastName.localeCompare(b.lastName)),
        ),
      (err) => setMessage(err.message),
    );
  }, [schoolId, classId]);

  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const parsed = lines.map(parseStudentLine);
  const ready = parsed.filter((s): s is NewStudent => s !== null);
  const problems = lines.filter((_, i) => parsed[i] === null);

  // A CSV/Excel file fills the same box, so the list can be checked before adding.
  async function importFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const { students, problems: fileProblems } = parseStudentTable(await readRows(file));
      const clean = (v: string | null) => (v ?? "").replace(/,/g, " ");
      setText(
        students
          .map((s) => [s.lastName, s.firstName, s.gender ?? "", s.admissionNo ?? ""].map(clean).join(", "))
          .join("\n"),
      );
      setMessage(
        `Loaded ${students.length} students from ${file.name}.` +
          (fileProblems.length ? ` Skipped: ${fileProblems.join("; ")}` : " Check the list, then click Add students."),
      );
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not read the file");
    }
  }

  async function add(e: FormEvent) {
    e.preventDefault();
    const body = { schoolId, classId, students: ready };
    if (await save(() => apiPost("/roster/students", body), setMessage, `Added ${ready.length} students`)) {
      setText("");
    }
  }

  return (
    <div>
      <h3>Students</h3>
      <select value={classId} onChange={(e) => setClassId(e.target.value)}>
        <option value="">Choose a class</option>
        {classes.map((k) => <option key={k.classId} value={k.classId}>{k.name}</option>)}
      </select>

      {classId && (
        <>
          <ol>
            {enrolled.map((s) => (
              <li key={s.studentId}>
                {s.lastName}, {s.firstName}
                {s.gender ? ` · ${s.gender}` : ""}
                {s.admissionNo ? ` · ${s.admissionNo}` : ""}
              </li>
            ))}
          </ol>
          <p>
            Upload a list: <input type="file" accept=".csv,.xlsx" onChange={importFile} />
          </p>
          <form onSubmit={add} style={{ display: "grid", gap: 8, maxWidth: 480 }}>
            <textarea rows={8} value={text} onChange={(e) => setText(e.target.value)}
              placeholder={"Or type one student per line: Surname, First name, Gender, Admission no.\nOkafor, Ada, F, ADM/2024/015\nBello, Musa, M"} />
            <p>
              {ready.length} ready to add
              {problems.length > 0 && ` · ${problems.length} line(s) need a surname and first name: ${problems.join("; ")}`}
            </p>
            <button type="submit" disabled={ready.length === 0 || problems.length > 0}>
              Add students
            </button>
          </form>
        </>
      )}
      <p>{message}</p>
    </div>
  );
}

function ClosuresSection({ schoolId, term }: { schoolId: string; term: Term }) {
  const [form, setForm] = useState({ date: "", reason: "" });
  const [message, setMessage] = useState("");

  async function add(e: FormEvent) {
    e.preventDefault();
    const body = { schoolId, termId: term.termId, ...form };
    if (await save(() => apiPost("/roster/closures", body), setMessage, "Closure day added")) {
      setForm({ date: "", reason: "" });
    }
  }

  return (
    <div>
      <h3>Closure days · {term.termId}</h3>
      <ul>
        {(term.closureDays ?? []).map((d) => <li key={d.date}>{d.date} · {d.reason}</li>)}
      </ul>
      <form onSubmit={add} style={formStyle}>
        <input type="date" value={form.date} required onChange={(e) => setForm({ ...form, date: e.target.value })} />
        <input placeholder="Reason, e.g. Public holiday" value={form.reason} required
          onChange={(e) => setForm({ ...form, reason: e.target.value })} />
        <button type="submit">Add closure day</button>
      </form>
      <p>{message}</p>
    </div>
  );
}