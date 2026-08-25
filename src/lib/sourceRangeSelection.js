import { getVisualAssetPayload } from "./timeline.js";

const MIN_PLAYBACK_RATE = 0.25;
const MAX_PLAYBACK_RATE = 4;

function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value));
}

export function normalizeFixedSourceRange({
  sourceDuration,
  outputDuration,
  sourceStart = 0,
  shortSourceMode = "slow",
} = {}) {
  const safeSourceDuration = Math.max(0, Number(sourceDuration) || 0);
  const safeOutputDuration = Math.max(0.05, Number(outputDuration) || 0.05);
  const requestedSourceSpan = safeOutputDuration;
  const availableSourceSpan = Math.min(safeSourceDuration, requestedSourceSpan);
  const maximumStart = Math.max(0, safeSourceDuration - availableSourceSpan);
  const safeSourceStart = clamp(Number(sourceStart) || 0, 0, maximumStart);

  if (availableSourceSpan + 0.001 >= requestedSourceSpan) {
    return {
      sourceStart: safeSourceStart,
      sourceEnd: safeSourceStart + requestedSourceSpan,
      sourceDuration: requestedSourceSpan,
      outputDuration: safeOutputDuration,
      playbackRate: 1,
      fillMode: "none",
    };
  }

  if (shortSourceMode === "loop") {
    return {
      sourceStart: safeSourceStart,
      sourceEnd: safeSourceStart + availableSourceSpan,
      sourceDuration: availableSourceSpan,
      outputDuration: safeOutputDuration,
      playbackRate: 1,
      fillMode: "loop",
    };
  }

  const naturalRate = availableSourceSpan / safeOutputDuration;
  const playbackRate = clamp(naturalRate || MIN_PLAYBACK_RATE, MIN_PLAYBACK_RATE, MAX_PLAYBACK_RATE);
  return {
    sourceStart: safeSourceStart,
    sourceEnd: safeSourceStart + availableSourceSpan,
    sourceDuration: availableSourceSpan,
    outputDuration: safeOutputDuration,
    playbackRate,
    fillMode: naturalRate + 0.001 < MIN_PLAYBACK_RATE ? "hold-last-frame" : "none",
  };
}

export function createReplacementVisualSegment(original, asset, { sourceStart = 0 } = {}) {
  const outputDuration = Math.max(0.05, Number(original?.duration) || 0.05);
  const isVideo = asset?.type === "video";
  const sourceRange = isVideo
    ? normalizeFixedSourceRange({
        sourceDuration: asset?.duration,
        outputDuration,
        sourceStart,
      })
    : {
        sourceStart: 0,
        sourceDuration: 0,
        playbackRate: 1,
        fillMode: "none",
      };
  return {
    ...original,
    ...getVisualAssetPayload(asset),
    id: original.id,
    duration: outputDuration,
    sourceStart: sourceRange.sourceStart,
    sourceDuration: sourceRange.sourceDuration,
    playbackRate: sourceRange.playbackRate,
    sourceFillMode: sourceRange.fillMode,
    sourceAudioDisabled: false,
  };
}

export function createAutoMusicSegment({
  id,
  sourceDuration,
  videoDuration,
  timelineStart = 0,
  sourceStart = 0,
  ...properties
} = {}) {
  const safeStart = Math.max(0, Number(timelineStart) || 0);
  const outputDuration = Math.max(0.05, (Number(videoDuration) || 0) - safeStart);
  const range = normalizeFixedSourceRange({
    sourceDuration,
    outputDuration,
    sourceStart,
    shortSourceMode: "loop",
  });
  return {
    ...properties,
    id,
    start: safeStart,
    duration: outputDuration,
    sourceStart: range.sourceStart,
    sourceDuration: range.sourceDuration,
    playbackRate: range.playbackRate,
    sourceFillMode: range.fillMode,
    sourceMediaDuration: Math.max(0, Number(sourceDuration) || 0),
    followVideoDuration: true,
  };
}

export function createManualMusicSegment(segment, {
  duration = segment?.duration,
  sourceStart = segment?.sourceStart,
} = {}) {
  const sourceMediaDuration = Math.max(
    0,
    Number(segment?.sourceMediaDuration) || Number(segment?.sourceDuration) || 0,
  );
  const outputDuration = Math.max(0.05, Number(duration) || 0.05);
  const range = normalizeFixedSourceRange({
    sourceDuration: sourceMediaDuration,
    outputDuration,
    sourceStart,
    shortSourceMode: "loop",
  });
  return {
    ...segment,
    duration: outputDuration,
    sourceStart: range.sourceStart,
    sourceDuration: range.sourceDuration,
    playbackRate: range.playbackRate,
    sourceFillMode: range.fillMode,
    sourceMediaDuration,
    followVideoDuration: false,
  };
}

export function getMusicSegmentSourceTime(segment, timelineTime) {
  const start = Math.max(0, Number(segment?.start) || 0);
  const duration = Math.max(0.05, Number(segment?.duration) || 0.05);
  const localTime = clamp((Number(timelineTime) || 0) - start, 0, duration);
  const playbackRate = clamp(Number(segment?.playbackRate) || 1, MIN_PLAYBACK_RATE, MAX_PLAYBACK_RATE);
  const sourceStart = Math.max(0, Number(segment?.sourceStart) || 0);
  const sourceDuration = Math.max(0, Number(segment?.sourceDuration) || 0);
  const sourceLocalTime = localTime * playbackRate;
  return sourceStart + (
    segment?.sourceFillMode === "loop" && sourceDuration > 0.001
      ? sourceLocalTime % sourceDuration
      : Math.min(sourceLocalTime, sourceDuration || sourceLocalTime)
  );
}

export function getSourceRangePreviewLabel(kind, playing = false) {
  if (kind === "music") return playing ? "暂停试听" : "试听选中部分";
  return playing ? "暂停预览" : "预览选中部分";
}
