import { useEffect, useState, type FormEvent } from "react";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from "firebase/auth";
import { auth } from "./lib/firebase";
import { UploadTest } from "./UploadTest";
import { AdminPanel } from "./AdminPanel";
import { Attendance } from "./Attendance";

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [role, setRole] = useState<string | null>(null);
  const [schoolId, setSchoolId] = useState<string | null>(null);

  // Firebase remembers the sign-in, so a returning teacher goes straight in.
    useEffect(
    () =>
      onAuthStateChanged(auth, async (u) => {
        setUser(u);
        if (u) {
          const token = await u.getIdTokenResult();
          setRole((token.claims.role as string) ?? null);
          setSchoolId((token.claims.schoolId as string) ?? null);
        } else {
          setRole(null);
          setSchoolId(null);
        }
        setChecking(false);
      }),
    [],
  );

  async function handleSignIn(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch {
      setError("Email or password is incorrect.");
    } finally {
      setBusy(false);
    }
  }

  if (checking) return <p style={{ padding: 24 }}>Loading…</p>;

  if (user) {
    return (
      <main style={{ padding: 24, fontFamily: "system-ui" }}>
        <h1>Signed in</h1>
        <p>{user.email}</p>
        <p>Role: {role ?? "none assigned"}</p>
        <button onClick={() => signOut(auth)}>Sign out</button>
        {schoolId && <Attendance schoolId={schoolId} uid={user.uid} role={role ?? ""} />}
        <UploadTest />
        {(role === "platform_admin" || role === "school_admin") && (
          <AdminPanel role={role} schoolId={schoolId} />
        )}
      </main>
    );
  }

  return (
    <main style={{ padding: 24, maxWidth: 360, fontFamily: "system-ui" }}>
      <h1>Sign in</h1>
      <form onSubmit={handleSignIn} style={{ display: "grid", gap: 12 }}>
        <input
          type="email"
          placeholder="Email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <input
          type="password"
          placeholder="Password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        <button type="submit" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
        {error && <p style={{ color: "crimson" }}>{error}</p>}
      </form>
    </main>
  );
}