// Storage adapter: the rest of the code talks to this interface only.
// Today the implementation is S3; later a GCS implementation is added and
// STORAGE_PROVIDER switches between them. No other code changes.

export type BucketKind = "rawImages" | "landing";

export interface StorageAdapter {
  /** A short-lived URL the browser can upload one file to directly. */
  createUploadUrl(
    bucket: BucketKind,
    path: string,
    contentType: string,
    expiresInSeconds?: number,
  ): Promise<string>;

  /** A short-lived URL for viewing a private file (e.g. on the review screen). */
  createDownloadUrl(
    bucket: BucketKind,
    path: string,
    expiresInSeconds?: number,
  ): Promise<string>;

  /** Write a file from the server side (used for JSONL exports). */
  putObject(
    bucket: BucketKind,
    path: string,
    body: string | Uint8Array,
    contentType: string,
  ): Promise<void>;
}

// Paths are the same on S3 and GCS, so the move needs no path changes.
export const paths = {
  rawImage: (
    type: "attendance" | "results" | "roster",
    schoolId: string,
    date: string,
    submissionId: string,
    index: number,
  ) => `${type}/school=${schoolId}/date=${date}/${submissionId}/${index}.jpg`,

  landing: (
    type: "attendance" | "results",
    schoolId: string,
    date: string,
    submissionId: string,
  ) => `${type}/school=${schoolId}/date=${date}/${submissionId}.jsonl`,

  reference: (entity: string, date: string, exportId: string) =>
    `reference/${entity}/date=${date}/${exportId}.jsonl`,
};
