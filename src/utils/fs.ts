import fs from "node:fs/promises";
import path from "node:path";

import { env } from "../config/env.js";
import type { WorkerJobPaths } from "../types/render-job.types.js";

export async function ensureDir(dirPath: string): Promise<void> {
  await fs.mkdir(dirPath, { recursive: true });
}

export async function removeDirSafe(dirPath: string): Promise<void> {
  await fs.rm(dirPath, { recursive: true, force: true });
}

export async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

export function createJobPaths(jobId: string): WorkerJobPaths {
  const jobDir = path.join(env.workerTmpDir, jobId);

  return {
    jobDir,
    inputVideoPath: path.join(jobDir, "input.mp4"),
    outputVideoPath: path.join(jobDir, "output.mp4"),
    watermarkPath: path.join(jobDir, "watermark.png"),
    captionsPath: path.join(jobDir, "captions.srt"),
    musicPath: path.join(jobDir, "music.mp3"),
  };
}
