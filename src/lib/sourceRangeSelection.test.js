import assert from "node:assert/strict";
import test from "node:test";

import {
  createAutoMusicSegment,
  createManualMusicSegment,
  createReplacementVisualSegment,
  getSourceRangePreviewLabel,
  getMusicSegmentSourceTime,
  normalizeFixedSourceRange,
} from "./sourceRangeSelection.js";

test("fixed source range keeps the requested output length and clamps its source position", () => {
  assert.deepEqual(normalizeFixedSourceRange({
    sourceDuration: 60,
    outputDuration: 20,
    sourceStart: 35,
  }), {
    sourceStart: 35,
    sourceEnd: 55,
    sourceDuration: 20,
    outputDuration: 20,
    playbackRate: 1,
    fillMode: "none",
  });

  assert.equal(normalizeFixedSourceRange({
    sourceDuration: 60,
    outputDuration: 20,
    sourceStart: 55,
  }).sourceStart, 40);
});

test("looping music source time wraps inside the selected source window", () => {
  const segment = {
    start: 0,
    duration: 20,
    sourceStart: 35,
    sourceDuration: 5,
    playbackRate: 1,
    sourceFillMode: "loop",
  };
  assert.equal(getMusicSegmentSourceTime(segment, 3), 38);
  assert.equal(getMusicSegmentSourceTime(segment, 7), 37);
});

test("short source keeps output duration with controlled slow or last-frame fill", () => {
  assert.deepEqual(normalizeFixedSourceRange({
    sourceDuration: 3,
    outputDuration: 5,
    sourceStart: 2,
  }), {
    sourceStart: 0,
    sourceEnd: 3,
    sourceDuration: 3,
    outputDuration: 5,
    playbackRate: 0.6,
    fillMode: "none",
  });

  const veryShort = normalizeFixedSourceRange({ sourceDuration: 0.5, outputDuration: 5 });
  assert.equal(veryShort.outputDuration, 5);
  assert.equal(veryShort.playbackRate, 0.25);
  assert.equal(veryShort.fillMode, "hold-last-frame");
});

test("visual replacement changes media but preserves clip identity, duration and styling", () => {
  const original = {
    id: "visual-a",
    duration: 4,
    filterId: "warm",
    transitionId: "fade",
    sourceAudioDisabled: true,
    src: "old.mp4",
  };
  const asset = {
    id: "asset-new",
    type: "video",
    src: "new.mp4",
    name: "new",
    duration: 30,
    width: 1080,
    height: 1920,
  };
  const next = createReplacementVisualSegment(original, asset, { sourceStart: 12 });

  assert.equal(next.id, "visual-a");
  assert.equal(next.duration, 4);
  assert.equal(next.assetId, "asset-new");
  assert.equal(next.sourceStart, 12);
  assert.equal(next.sourceDuration, 4);
  assert.equal(next.filterId, "warm");
  assert.equal(next.transitionId, "fade");
  assert.equal(next.sourceAudioDisabled, false);
});

test("auto music ends with the video while manual music keeps an independent length", () => {
  const automatic = createAutoMusicSegment({
    id: "music-a",
    sourceDuration: 60,
    videoDuration: 20,
    timelineStart: 3,
    sourceStart: 35,
  });
  assert.equal(automatic.start, 3);
  assert.equal(automatic.duration, 17);
  assert.equal(automatic.sourceStart, 35);
  assert.equal(automatic.sourceDuration, 17);
  assert.equal(automatic.followVideoDuration, true);

  const manual = createManualMusicSegment(automatic, { duration: 12, sourceStart: 40 });
  assert.equal(manual.duration, 12);
  assert.equal(manual.sourceStart, 40);
  assert.equal(manual.followVideoDuration, false);
});

test("video uses preview wording while music keeps listening wording", () => {
  assert.equal(getSourceRangePreviewLabel("video"), "预览选中部分");
  assert.equal(getSourceRangePreviewLabel("video", true), "暂停预览");
  assert.equal(getSourceRangePreviewLabel("music"), "试听选中部分");
  assert.equal(getSourceRangePreviewLabel("music", true), "暂停试听");
});
