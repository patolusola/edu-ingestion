import "./firebaseAdmin";
import { FieldValue, getFirestore, type QueryDocumentSnapshot } from "firebase-admin/firestore";
import { attendanceRecords, paths, toJsonl, type AttendanceSubmission } from "@edu/shared";
import { createStorage } from "./storage";

const db = getFirestore();
const storage = createStorage();
const inFlight = new Set<string>();

// A problem with the register itself: retrying won't help.
class RejectError extends Error {}

async function exportOne(snap: QueryDocumentSnapshot): Promise<void> {
  const key = snap.ref.path;
  if (inFlight.has(key)) return;
  inFlight.add(key);
  const sub = snap.data() as AttendanceSubmission;

  try {
    const cls = await db.doc(`schools/${sub.schoolId}/classes/${sub.classId}`).get();
    if (!cls.exists || cls.get("termId") !== sub.termId) {
      throw new RejectError("Class not found for this term");
    }

    if (sub.status === "taken") {
      const enrolled = await db
        .collection(`schools/${sub.schoolId}/enrollments`)
        .where("classId", "==", sub.classId)
        .get();
      const ids = new Set(enrolled.docs.map((d) => d.get("studentId") as string));
      const unknown = Object.keys(sub.marks).filter((id) => !ids.has(id));
      if (unknown.length) throw new RejectError(`Students not in this class: ${unknown.join(", ")}`);
    }

    let records;
    try {
      records = attendanceRecords(sub);
    } catch (err) {
      throw new RejectError(err instanceof Error ? err.message : "Does not match the data contract");
    }

    const path = paths.landing("attendance", sub.schoolId, sub.date, sub.submissionId);
    await storage.putObject("landing", path, toJsonl(records), "application/jsonl");
    await snap.ref.update({
      exportStatus: "exported",
      exportedPath: path,
      exportedAt: FieldValue.serverTimestamp(),
    });
    console.log(`Exported attendance ${sub.submissionId}: ${records.length} records`);
  } catch (err) {
    if (err instanceof RejectError) {
      await snap.ref.update({ exportStatus: "rejected", exportError: err.message });
      console.warn(`Rejected attendance ${sub.submissionId}: ${err.message}`);
    } else {
      // Storage or network problem: try again in a minute.
      console.error(`Attendance export failed for ${sub.submissionId}, retrying in 60s`, err);
      setTimeout(() => void exportOne(snap), 60_000);
    }
  } finally {
    inFlight.delete(key);
  }
}

// Watch for registers waiting to be exported, across all schools.
export function startAttendanceExporter() {
  db.collectionGroup("attendance")
    .where("exportStatus", "==", "pending")
    .onSnapshot(
      (snap) =>
        snap.docChanges().forEach((change) => {
          if (change.type === "added") void exportOne(change.doc);
        }),
      (err) => console.error("Attendance exporter stopped:", err.message),
    );
  console.log("Attendance exporter is watching for new registers");
}