import fs from "node:fs/promises";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";

import type {
  MusicTrackId,
  RenderCaption,
  StylePreset,
  WorkerJobPaths,
} from "../types/render-job.types.js";

const execFileAsync = promisify(execFile);
const ffmpegTimeoutMs = 180_000;

const captionStyleByPreset: Record<StylePreset, string> = {
  classic:
    "FontName=Arial,FontSize=24,PrimaryColour=&HFFFFFF&,OutlineColour=&H000000&,BorderStyle=1,Outline=2",
  prestige:
    "FontName=Georgia,FontSize=24,PrimaryColour=&HFFFFFF&,OutlineColour=&H00D7FF&,BorderStyle=1,Outline=2,Shadow=1",
  bold_yellow:
    "FontName=Impact,FontSize=28,PrimaryColour=&H00FFFF&,OutlineColour=&H800080&,BorderStyle=1,Outline=3",
  soft:
    "FontName=Trebuchet MS,FontSize=24,PrimaryColour=&HEEEEEE&,OutlineColour=&H777777&,BorderStyle=1,Outline=1",
  minimal:
    "FontName=Helvetica,FontSize=20,PrimaryColour=&HFFFFFF&,BorderStyle=1,Outline=0",
};

function formatSrtTimestamp(totalSeconds: number): string {
  const clamped = Math.max(totalSeconds, 0);
  const totalMilliseconds = Math.round(clamped * 1000);
  const hours = Math.floor(totalMilliseconds / 3_600_000);
  const minutes = Math.floor((totalMilliseconds % 3_600_000) / 60_000);
  const seconds = Math.floor((totalMilliseconds % 60_000) / 1000);
  const milliseconds = totalMilliseconds % 1000;

  return [
    hours.toString().padStart(2, "0"),
    minutes.toString().padStart(2, "0"),
    seconds.toString().padStart(2, "0"),
  ].join(":") + `,${milliseconds.toString().padStart(3, "0")}`;
}

function sanitizeCaptionText(text: string): string {
  return text.replace(/[\r\n]+/g, " ").trim();
}

function escapeFilterPath(filePath: string): string {
  return filePath.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
}

export async function generateCaptionsSrt(
  captions: RenderCaption[],
  outputPath: string,
  videoDurationSeconds?: number
): Promise<void> {
  const normalizedCaptions = captions
    .map((caption) => ({
      time: Math.max(0, caption.time),
      text: sanitizeCaptionText(caption.text),
    }))
    .filter((caption) => caption.text.length > 0)
    .sort((left, right) => left.time - right.time);

  if (normalizedCaptions.length === 0) {
    await fs.writeFile(outputPath, "", "utf8");
    return;
  }

  const lines: string[] = [];

  normalizedCaptions.forEach((caption, index) => {
    const nextCaption = normalizedCaptions[index + 1];
    const rawEndTime = nextCaption ? nextCaption.time : caption.time + 3;
    const boundedEndTime =
      typeof videoDurationSeconds === "number"
        ? Math.min(rawEndTime, videoDurationSeconds)
        : rawEndTime;
    const endTime = Math.max(caption.time + 0.5, boundedEndTime);

    lines.push(String(index + 1));
    lines.push(
      `${formatSrtTimestamp(caption.time)} --> ${formatSrtTimestamp(endTime)}`
    );
    lines.push(caption.text);
    lines.push("");
  });

  await fs.writeFile(outputPath, lines.join("\n"), "utf8");
}

export async function getVideoDuration(videoPath: string): Promise<number> {
  try {
    const { stdout } = await execFileAsync("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "default=noprint_wrappers=1:nokey=1",
      videoPath,
    ]);

    const duration = Number(stdout.trim());

    if (!Number.isFinite(duration) || duration <= 0) {
      throw new Error("ffprobe returned an invalid duration.");
    }

    return duration;
  } catch (error) {
    throw new Error(
      `Failed to inspect video duration: ${
        error instanceof Error ? error.message : "Unknown ffprobe error"
      }`
    );
  }
}

function buildFilterComplex(input: {
  paths: WorkerJobPaths;
  hasCaptions: boolean;
  hasMusic: boolean;
  stylePreset: StylePreset;
}): string {
  const style = captionStyleByPreset[input.stylePreset];
  const subtitlesFilter = `subtitles='${escapeFilterPath(
    input.paths.captionsPath
  )}':force_style='${style}'`;

  if (input.hasCaptions && input.hasMusic) {
    return `[0:v]${subtitlesFilter}[sub];[sub][2:v]overlay=W-w-40:H-h-40[outv]`;
  }

  if (!input.hasCaptions && input.hasMusic) {
    return `[0:v][2:v]overlay=W-w-40:H-h-40[outv]`;
  }

  if (input.hasCaptions && !input.hasMusic) {
    return `[0:v]${subtitlesFilter}[sub];[sub][1:v]overlay=W-w-40:H-h-40[outv]`;
  }

  return `[0:v][1:v]overlay=W-w-40:H-h-40[outv]`;
}

function runFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", args, {
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stderr = "";
    let stdout = "";
    let didTimeout = false;

    const timeoutId = setTimeout(() => {
      didTimeout = true;
      child.kill("SIGKILL");
    }, ffmpegTimeoutMs);

    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString();
    });

    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });

    child.on("error", (error) => {
      clearTimeout(timeoutId);
      reject(new Error(`Failed to start FFmpeg: ${error.message}`));
    });

    child.on("close", (code) => {
      clearTimeout(timeoutId);

      if (didTimeout) {
        reject(new Error("FFmpeg timed out after 180 seconds."));
        return;
      }

      if (code === 0) {
        resolve();
        return;
      }

      reject(
        new Error(
          `FFmpeg exited with code ${code}. ${stderr || stdout || "No output."}`
        )
      );
    });
  });
}

export async function renderVideo(input: {
  paths: WorkerJobPaths;
  captions: RenderCaption[];
  stylePreset: StylePreset;
  musicTrackId: MusicTrackId;
}): Promise<{ durationSeconds: number; renderDurationSeconds: number }> {
  const durationSeconds = await getVideoDuration(input.paths.inputVideoPath);
  await generateCaptionsSrt(
    input.captions,
    input.paths.captionsPath,
    durationSeconds
  );

  const hasCaptions = input.captions.some(
    (caption) => sanitizeCaptionText(caption.text).length > 0
  );
  const hasMusic = input.musicTrackId !== "none" && Boolean(input.paths.musicPath);
  const filterComplex = buildFilterComplex({
    paths: input.paths,
    hasCaptions,
    hasMusic,
    stylePreset: input.stylePreset,
  });

  const args = ["-y", "-i", input.paths.inputVideoPath];

  if (hasMusic) {
    args.push("-i", input.paths.musicPath!);
  }

  args.push("-i", input.paths.watermarkPath);
  args.push("-filter_complex", filterComplex);
  args.push("-map", "[outv]");

  if (hasMusic) {
    args.push("-map", "1:a");

    const fadeStart = Math.max(durationSeconds - 5, 0);

    if (durationSeconds > 5) {
      args.push("-af", `afade=t=out:st=${fadeStart}:d=5`);
    }

    args.push("-shortest");
  } else {
    args.push("-map", "0:a?");
  }

  args.push(
    "-c:v",
    "libx264",
    "-c:a",
    "aac",
    "-preset",
    "veryfast",
    "-crf",
    "23",
    input.paths.outputVideoPath
  );

  const renderStartedAt = Date.now();
  await runFfmpeg(args);
  const renderDurationSeconds = (Date.now() - renderStartedAt) / 1000;

  return {
    durationSeconds,
    renderDurationSeconds,
  };
}
