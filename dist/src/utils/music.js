const musicKeyByTrackId = {
    soft_morning: "video-editor/music/soft-morning.mp3",
    urban_walk: "video-editor/music/urban-walk.mp3",
    prestige: "video-editor/music/prestige.mp3",
    clean_slate: "video-editor/music/clean-slate.mp3",
    tbc_track: "video-editor/music/tbc-track.mp3",
};
export function getMusicS3Key(musicTrackId) {
    if (musicTrackId === "none") {
        return null;
    }
    return musicKeyByTrackId[musicTrackId];
}
