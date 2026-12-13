import { useEffect, useState, type FormEvent } from "react";
import { collection, onSnapshot, orderBy, query } from "firebase/firestore";
import { sendPasswordResetEmail } from "firebase/auth";
import { auth, db } from "./lib/firebase";
import { apiPost } from "./lib/api";
import { SchoolSetup } from "./SchoolSetup";

type School = { schoolId: string; name: string; lga: string; state: string };
type StaffUser = { uid: string; email: string; displayName: string; role: string; status: string };

export function AdminPanel({ role, schoolId }: { role: string; schoolId: string | null }) {
  const isPlatformAdmin = role === "platform_admin";
  const [selectedSchool, setSelectedSchool] = useState<string | null>(schoolId);

  return (
    <section style={{ marginTop: 32 }}>
      <h2>Admin</h2>
      {isPlatformAdmin && (
        <SchoolsSection selected={selectedSchool} onSelect={setSelectedSchool} />
      )}
      {selectedSchool ? (
        <>
          <StaffSection schoolId={selectedSchool} />
          <SchoolSetup schoolId={selectedSchool} />
        </>
      ) : (
        <p>Select a school to manage its staff.</p>
      )}
    </section>
  );
}

function SchoolsSection({
  selected,
  onSelect,
}: {
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const [schools, setSchools] = useState<School[]>([]);
  const [form, setForm] = useState({ name: "", lga: "", state: "" });
  const [message, setMessage] = useState("");

  useEffect(
    () =>
      onSnapshot(
        query(collection(db, "schools"), orderBy("name")),
        (snap) => setSchools(snap.docs.map((d) => d.data() as School)),
        (err) => setMessage(`Could not load schools: ${err.message}`),
      ),
    [],
  );

  async function createSchool(e: FormEvent) {
    e.preventDefault();
    setMessage("Creating…");
    try {
      const { schoolId } = await apiPost<{ schoolId: string }>("/admin/schools", form);
      setForm({ name: "", lga: "", state: "" });
      setMessage(`Created ${schoolId}`);
      onSelect(schoolId);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Failed");
    }
  }

  return (
    <div>
      <h3>Schools</h3>
      <ul>
        {schools.map((s) => (
          <li key={s.schoolId}>
            <button onClick={() => onSelect(s.schoolId)} disabled={s.schoolId === selected}>
              {s.name}
            </button>{" "}
            {s.lga}, {s.state} · {s.schoolId}
          </li>
        ))}
      </ul>
      <form onSubmit={createSchool} style={{ display: "grid", gap: 8, maxWidth: 360 }}>
        <input placeholder="School name" value={form.name} required
          onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <input placeholder="LGA" value={form.lga} required
          onChange={(e) => setForm({ ...form, lga: e.target.value })} />
        <input placeholder="State" value={form.state} required
          onChange={(e) => setForm({ ...form, state: e.target.value })} />
        <button type="submit">Add school</button>
      </form>
      <p>{message}</p>
    </div>
  );
}

function StaffSection({ schoolId }: { schoolId: string }) {
  const [staff, setStaff] = useState<StaffUser[]>([]);
  const [form, setForm] = useState({ email: "", displayName: "", role: "teacher" });
  const [message, setMessage] = useState("");

  useEffect(
    () =>
      onSnapshot(
        query(collection(db, "schools", schoolId, "users"), orderBy("displayName")),
        (snap) => setStaff(snap.docs.map((d) => d.data() as StaffUser)),
        (err) => setMessage(`Could not load staff: ${err.message}`),
      ),
    [schoolId],
  );

  async function addStaff(e: FormEvent) {
    e.preventDefault();
    setMessage("Creating account…");
    try {
      await apiPost("/admin/users", { ...form, schoolId });
      // Firebase emails a link so they can set their own password.
      await sendPasswordResetEmail(auth, form.email.trim());
      setMessage(`Invite sent to ${form.email}`);
      setForm({ email: "", displayName: "", role: "teacher" });
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Failed");
    }
  }

  return (
    <div>
      <h3>Staff · {schoolId}</h3>
      <ul>
        {staff.map((u) => (
          <li key={u.uid}>
            {u.displayName} · {u.email} · {u.role} · {u.status}
          </li>
        ))}
      </ul>
      <form onSubmit={addStaff} style={{ display: "grid", gap: 8, maxWidth: 360 }}>
        <input placeholder="Full name" value={form.displayName} required
          onChange={(e) => setForm({ ...form, displayName: e.target.value })} />
        <input type="email" placeholder="Email" value={form.email} required
          onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
          <option value="teacher">Teacher</option>
          <option value="principal">Principal</option>
          <option value="school_admin">School admin</option>
        </select>
        <button type="submit">Add staff and send invite</button>
      </form>
      <p>{message}</p>
    </div>
  );
}