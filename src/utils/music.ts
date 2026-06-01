import type { MusicTrackId } from "../types/render-job.types.js";

const musicKeyByTrackId: Record<Exclude<MusicTrackId, "none">, string> = {
  soft_morning: "video-editor/music/soft-morning.mp3",
  urban_walk: "video-editor/music/urban-walk.mp3",
  prestige: "video-editor/music/prestige.mp3",
  clean_slate: "video-editor/music/clean-slate.mp3",
  tbc_track: "video-editor/music/tbc-track.mp3",
};

export function getMusicS3Key(musicTrackId: MusicTrackId): string | null {
  if (musicTrackId === "none") {
    return null;
  }

  return musicKeyByTrackId[musicTrackId];
}
