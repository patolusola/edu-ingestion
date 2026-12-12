import type { StorageAdapter } from "@edu/shared";
import { createS3Storage } from "./s3";

export function createStorage(): StorageAdapter {
  const provider = process.env.STORAGE_PROVIDER ?? "s3";
  switch (provider) {
    case "s3":
      return createS3Storage();
    // case "gcs": return createGcsStorage();  ← added when we move to Google Cloud
    default:
      throw new Error(`Unknown STORAGE_PROVIDER: ${provider}`);
  }
}