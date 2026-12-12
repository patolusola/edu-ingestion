import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { BucketKind, StorageAdapter } from "@edu/shared";
import { requireEnv } from "../env";

export function createS3Storage(): StorageAdapter {
  // AWS keys are read from .env automatically (AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY).
  // WHEN_REQUIRED stops the SDK adding checksums that make browser uploads fail.
  const client = new S3Client({
    region: requireEnv("AWS_REGION"),
    requestChecksumCalculation: "WHEN_REQUIRED",
  });

  const buckets: Record<BucketKind, string> = {
    rawImages: requireEnv("S3_RAW_IMAGES_BUCKET"),
    landing: requireEnv("S3_LANDING_BUCKET"),
  };

  return {
    createUploadUrl: (bucket, path, contentType, expiresInSeconds = 900) =>
      getSignedUrl(
        client,
        new PutObjectCommand({ Bucket: buckets[bucket], Key: path, ContentType: contentType }),
        { expiresIn: expiresInSeconds },
      ),

    createDownloadUrl: (bucket, path, expiresInSeconds = 900) =>
      getSignedUrl(client, new GetObjectCommand({ Bucket: buckets[bucket], Key: path }), {
        expiresIn: expiresInSeconds,
      }),

    async putObject(bucket, path, body, contentType) {
      await client.send(
        new PutObjectCommand({ Bucket: buckets[bucket], Key: path, Body: body, ContentType: contentType }),
      );
    },
  };
}