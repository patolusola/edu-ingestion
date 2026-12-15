import { useEffect, useState } from "react";
import { collection, doc, onSnapshot, query, serverTimestamp, setDoc, where } from "firebase/firestore";
import type { AttendanceSubmission, MarkValue, PeriodValue, SessionStatusValue } from "@edu/shared";
import { db } from "./lib/firebase";
import { useCollection } from "./lib/useCollection";
import { currentPeriod, todayInLagos } from "./lib/dates";

type Term = { termId: string; startDate: string; endDate: string; closureDays?: { date: string; reason: string }[] };
type SchoolClass = { classId: string; termId: string; name: string; formTeacherUid: string | null };
type Enrollment = { studentId: string; lastName: string; firstName: string };
type Saved = AttendanceSubmission & { pendingSync: boolean; exportError?: string };

// Tapping a student cycles their mark.
const NEXT: Record<MarkValue, MarkValue> = { present: "absent", absent: "late", late: "present" };
const LOOK: Record<MarkValue, { background: string; color: string; label: string }> = {
  present: { background: "#1b7f3b", color: "#ffffff", label: "✓ Present" },
  absent: { background: "#c62828", color: "#ffffff", label: "✗ Absent" },
  late: { background: "#f9a825", color: "#1a1a1a", label: "⏱ Late" },
};
const STATUS_LABEL: Record<SessionStatusValue, string> = {
  taken: "Register taken",
  not_taken: "Register not taken",
  school_closed: "School closed",
};

function syncLabel(s: Saved): string {
  if (s.pendingSync) return "Saved on this device · waiting for signal";
  if (s.exportStatus === "exported") return "Synced and exported";
  if (s.exportStatus === "rejected") return `Rejected: ${s.exportError ?? "please retake"}`;
  return "Synced · export pending";
}

// Live class list for a class.
function useEnrollments(schoolId: string, classId: string) {
  const [items, setItems] = useState<Enrollment[]>([]);
  useEffect(() => {
    if (!classId) return setItems([]);
    return onSnapshot(
      query(collection(db, `schools/${schoolId}/enrollments`), where("classId", "==", classId)),
      (snap) =>
        setItems(snap.docs.map((d) => d.data() as Enrollment).sort((a, b) => a.lastName.localeCompare(b.lastName))),
      (err) => console.error(err),
    );
  }, [schoolId, classId]);
  return items;
}

// Live registers saved for a class on a date, including ones still waiting to sync.
function useSubmissions(schoolId: string, classId: string, date: string) {
  const [items, setItems] = useState<Saved[]>([]);
  useEffect(() => {
    if (!classId) return setItems([]);
    return onSnapshot(
      query(
        collection(db, `schools/${schoolId}/attendance`),
        where("classId", "==", classId),
        where("date", "==", date),
      ),
      { includeMetadataChanges: true },
      (snap) =>
        setItems(
          snap.docs.map((d) => ({ ...(d.data() as Saved), pendingSync: d.metadata.hasPendingWrites })),
        ),
      (err) => console.error(err),
    );
  }, [schoolId, classId, date]);
  return items;
}

export function Attendance({ schoolId, uid, role }: { schoolId: string; uid: string; role: string }) {
  const today = todayInLagos();
  const terms = useCollection<Term>(`schools/${schoolId}/terms`, "startDate").items;
  const term = terms.find((t) => t.startDate <= today && today <= t.endDate) ?? terms.at(-1);
  const myClasses = useCollection<SchoolClass>(`schools/${schoolId}/classes`, "name").items.filter(
    (k) => k.termId === term?.termId && (role !== "teacher" || k.formTeacherUid === uid),
  );

  const [pickedClass, setPickedClass] = useState("");
  const classId = pickedClass || (myClasses.length === 1 ? myClasses[0].classId : "");
  const cls = myClasses.find((k) => k.classId === classId);
  const [date, setDate] = useState(today);
  const [period, setPeriod] = useState<PeriodValue>(currentPeriod());

  const students = useEnrollments(schoolId, classId);
  const saved = useSubmissions(schoolId, classId, date);
  const latest = (p: PeriodValue) =>
    saved.filter((s) => s.period === p).sort((a, b) => b.confirmedAt.localeCompare(a.confirmedAt))[0] ?? null;
  const current = latest(period);
  const morning = latest("morning");
  const closure = term?.closureDays?.find((d) => d.date === date);

  const [editing, setEditing] = useState(false);
  const [status, setStatus] = useState<SessionStatusValue>("taken");
  const [marks, setMarks] = useState<Record<string, MarkValue>>({});
  const [message, setMessage] = useState("");

  // Changing class, date or period closes any open draft.
  useEffect(() => setEditing(false), [classId, date, period]);

  function startDraft() {
    // Start from this period's last register; the afternoon starts from the morning.
    const start =
      current?.status === "taken"
        ? current.marks
        : period === "afternoon" && morning?.status === "taken"
          ? morning.marks
          : {};
    setMarks(Object.fromEntries(students.map((s) => [s.studentId, start[s.studentId] ?? "present"])));
    setStatus(current?.status ?? "taken");
    setMessage("");
    setEditing(true);
  }

  function confirm() {
    if (!cls) return;
    const submissionId = crypto.randomUUID();
    const sub: AttendanceSubmission = {
      submissionId,
      schoolId,
      classId,
      termId: cls.termId,
      date,
      period,
      status,
      marks: status === "taken" ? marks : {},
      enteredBy: uid,
      confirmedAt: new Date().toISOString(),
      supersedes: current?.submissionId ?? null,
      source: "manual",
      imagePaths: [],
      exportStatus: "pending",
    };
    // Not awaited on purpose: offline, this only finishes once signal returns.
    setDoc(doc(db, `schools/${schoolId}/attendance/${submissionId}`), { ...sub, syncedAt: serverTimestamp() }).catch(
      (err) => setMessage(`Could not save: ${err.message}`),
    );
    setEditing(false);
    setMessage("Saved.");
  }

  const counts = Object.values(marks).reduce(
    (acc, m) => ({ ...acc, [m]: acc[m] + 1 }),
    { present: 0, absent: 0, late: 0 } as Record<MarkValue, number>,
  );

  if (!term) return <p>No term set up yet.</p>;
  if (myClasses.length === 0) return <p>You are not the form teacher of any class this term.</p>;

  return (
    <section style={{ marginTop: 24, maxWidth: 520 }}>
      <h2>Attendance</h2>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <select value={classId} onChange={(e) => setPickedClass(e.target.value)}>
          <option value="">Choose class</option>
          {myClasses.map((k) => <option key={k.classId} value={k.classId}>{k.name}</option>)}
        </select>
        <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />
        <select value={period} onChange={(e) => setPeriod(e.target.value as PeriodValue)}>
          <option value="morning">Morning</option>
          <option value="afternoon">Afternoon</option>
        </select>
      </div>

      {classId && closure && (
        <p style={{ marginTop: 16 }}>
          <strong>School closed</strong> · {closure.reason}. No register is needed for this day.
        </p>
      )}  
      {classId && !editing && !closure && (
        <div style={{ marginTop: 16 }}>
          {current ? (
            <>
              <p>
                <strong>{STATUS_LABEL[current.status]}</strong>
                {current.status === "taken" &&
                  ` · ${Object.values(current.marks).filter((m) => m === "absent").length} absent`}
                {" · "}
                {new Date(current.confirmedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              </p>
              <p>{syncLabel(current)}</p>
              <button onClick={startDraft} disabled={students.length === 0}>Correct this register</button>
            </>
          ) : (
            <>
              <p>The {period} register has not been taken yet.</p>
              <button onClick={startDraft} disabled={students.length === 0}>Take {period} register</button>
            </>
          )}
          {students.length === 0 && <p>This class has no students yet.</p>}
        </div>
      )}

      {editing && (
        <div style={{ marginTop: 16 }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
            {(["taken", "not_taken", "school_closed"] as const).map((s) => (
              <label key={s}>
                <input type="radio" checked={status === s} onChange={() => setStatus(s)} /> {STATUS_LABEL[s]}
              </label>
            ))}
          </div>

          {status === "taken" && (
            <>
              <p>
                Tap a name to change it. {counts.present} present · {counts.absent} absent · {counts.late} late
              </p>
              <ol style={{ listStyle: "none", padding: 0, display: "grid", gap: 6 }}>
                {students.map((s) => {
                  const m = marks[s.studentId] ?? "present";
                  const before = period === "afternoon" && morning?.status === "taken" ? morning.marks[s.studentId] : undefined;
                  const changed = before !== undefined && before !== m;
                  return (
                    <li key={s.studentId}>
                      <button
                        type="button"
                        onClick={() => setMarks({ ...marks, [s.studentId]: NEXT[m] })}
                        style={{
                          width: "100%", textAlign: "left", padding: 14, borderRadius: 8,
                          fontSize: 16, fontWeight: 600,
                          background: LOOK[m].background,
                          color: LOOK[m].color,
                          border: changed ? "4px solid #1f6feb" : "1px solid transparent",
                          boxShadow: changed ? "0 0 0 2px #ffffff inset" : "none",
                        }}
                      >
                        {s.lastName}, {s.firstName} · <strong>{LOOK[m].label}</strong>
                        {changed && " · changed since morning"}
                      </button>
                    </li>
                  );
                })}
              </ol>
            </>
          )}

          <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
            <button onClick={confirm}>Confirm {period} register</button>
            <button onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </div>
      )}

      <p>{message}</p>
    </section>
  );
}