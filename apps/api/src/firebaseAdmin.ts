import { applicationDefault, getApps, initializeApp } from "firebase-admin/app";
import { requireEnv } from "./env";

// Uses the service account key from GOOGLE_APPLICATION_CREDENTIALS.
if (getApps().length === 0) {
  initializeApp({
    credential: applicationDefault(),
    projectId: requireEnv("FIREBASE_PROJECT_ID"),
  });
}