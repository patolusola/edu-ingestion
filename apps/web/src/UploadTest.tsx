import { useState, type ChangeEvent } from "react";
import { apiPost } from "./lib/api";
import { compressImage } from "./lib/compressImage";

export function UploadTest() {
  const [status, setStatus] = useState("");

  async function handleFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setStatus("Compressing…");
      const blob = await compressImage(file);

      setStatus(`Uploading ${(blob.size / 1024).toFixed(0)} KB…`);
      const { url, path } = await apiPost<{ url: string; path: string }>("/uploads/sign", {
        type: "attendance",
        schoolId: "SCH-TEST",
        submissionId: crypto.randomUUID(),
        index: 0,
        contentType: "image/jpeg",
      });

      const res = await fetch(url, {
        method: "PUT",
        headers: { "Content-Type": "image/jpeg" },
        body: blob,
      });
      if (!res.ok) throw new Error(`S3 upload failed: ${res.status}`);
      setStatus(`Uploaded to ${path}`);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Upload failed");
    } finally {
      e.target.value = "";
    }
  }

  return (
    <section style={{ marginTop: 24 }}>
      <h2>Test photo upload</h2>
      <input type="file" accept="image/*" capture="environment" onChange={handleFile} />
      <p>{status}</p>
    </section>
  );
}