import { config } from "dotenv";
import path from "node:path";

config();

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

function parseMaxConcurrentJobs(value: string | undefined): number {
  if (!value?.trim()) {
    return 1;
  }

  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error("MAX_CONCURRENT_JOBS must be a positive integer.");
  }

  return parsed;
}

const workerTmpDir =
  process.env.WORKER_TMP_DIR?.trim() || path.resolve(process.cwd(), "tmp");

export const env = {
  awsRegion: requireEnv("AWS_REGION"),
  s3Bucket: requireEnv("S3_BUCKET"),
  sqsRenderQueueUrl: requireEnv("SQS_RENDER_QUEUE_URL"),
  backendInternalUrl: requireEnv("BACKEND_INTERNAL_URL").replace(/\/+$/, ""),
  internalApiSecret: requireEnv("INTERNAL_API_SECRET"),
  workerTmpDir,
  maxConcurrentJobs: parseMaxConcurrentJobs(process.env.MAX_CONCURRENT_JOBS),
};
