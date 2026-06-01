import fs from "node:fs/promises";
import path from "node:path";
import { env } from "../config/env.js";
export async function ensureDir(dirPath) {
    await fs.mkdir(dirPath, { recursive: true });
}
export async function removeDirSafe(dirPath) {
    await fs.rm(dirPath, { recursive: true, force: true });
}
export async function fileExists(filePath) {
    try {
        await fs.access(filePath);
        return true;
    }
    catch {
        return false;
    }
}
export function createJobPaths(jobId) {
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
