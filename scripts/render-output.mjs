import { link } from "node:fs/promises";

// Keep filesystem publication out of the pure render-plan builder. The caller
// probes/decodes the temporary file and removes it after publication or failure.
export async function publishRenderOutput({ temporary, output, plan, probe }) {
  const video = probe.streams?.find(stream => stream.codec_type === "video");
  const audio = probe.streams?.find(stream => stream.codec_type === "audio");
  const duration = Number(probe.format?.duration);
  const videoDuration = Number(video?.duration);
  const frameCount = Number(video?.nb_read_frames);
  const tolerance = Math.max(1 / plan.frameRate, 0.05);
  const validDuration = value => Number.isFinite(value) && Math.abs(value - plan.duration) <= tolerance;
  if (!video || video.width !== plan.width || video.height !== plan.height
      || !validDuration(duration) || !validDuration(videoDuration)
      || !Number.isFinite(frameCount) || frameCount <= 0 || Math.abs(frameCount - plan.duration * plan.frameRate) > 1
      || Boolean(audio) !== plan.hasAudio || (audio && !validDuration(Number(audio.duration)))) {
    throw Object.assign(new Error("Rendered video failed dimension, duration, frame-count or audio verification"), { code: "RENDER_VERIFICATION_FAILED" });
  }
  try {
    // Both paths are on the same filesystem. Linking is atomic and fails if an
    // output already exists, including a competing render publishing it first.
    await link(temporary, output);
  } catch (error) {
    if (error.code === "EEXIST") throw Object.assign(new Error("Output already exists; choose a new versioned filename"), { code: "OUTPUT_EXISTS", cause: error });
    throw error;
  }
  return { duration, width: video.width, height: video.height, hasAudio: Boolean(audio), frameCount };
}
