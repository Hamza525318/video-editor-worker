export interface RenderCaption {
  time: number;
  text: string;
}

export type StylePreset =
  | "classic"
  | "prestige"
  | "bold_yellow"
  | "soft"
  | "minimal";

export type MusicTrackId =
  | "none"
  | "soft_morning"
  | "urban_walk"
  | "prestige"
  | "clean_slate"
  | "tbc_track";

export interface RenderJobMessage {
  eventType: "VIDEO_RENDER_REQUESTED";
  jobId: string;
  videoId: string;
  inputS3Key: string;
  outputS3Key: string;
  captions: RenderCaption[];
  stylePreset: StylePreset;
  musicTrackId: MusicTrackId;
  requestedAt: string;
}

export interface WorkerJobPaths {
  jobDir: string;
  inputVideoPath: string;
  outputVideoPath: string;
  watermarkPath: string;
  captionsPath: string;
  musicPath?: string;
}
