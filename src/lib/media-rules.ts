export type MediaKind = "image" | "video" | "audio";

/** 允许上传的类型与大小上限 */
export const MEDIA_RULES: Record<MediaKind, { mimes: Record<string, string>; maxBytes: number }> = {
  image: {
    mimes: { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" },
    maxBytes: 15 * 1024 * 1024,
  },
  video: {
    mimes: { "video/mp4": "mp4", "video/webm": "webm" },
    maxBytes: 200 * 1024 * 1024,
  },
  audio: {
    mimes: { "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/ogg": "ogg", "audio/wav": "wav" },
    maxBytes: 40 * 1024 * 1024,
  },
};
