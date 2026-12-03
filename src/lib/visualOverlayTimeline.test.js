import test from "node:test";
import assert from "node:assert/strict";
import { createVisualOverlaySegment, compactVisualOverlayLanes, getVisualOverlayLanes, normalizeVideoTrackCount, isVisualOverlayLocked, trimVisualOverlaySegment, updateVisualOverlayTiming, createMainVisualFromOverlay, getVisualOverlayMoveError, reorderVideoTrack } from "./visualOverlayTimeline.js";

const clip = { id: "v", src: "blob:test", type: "video", start: 5, duration: 4, sourceStart: 2, sourceDuration: 8, sourceMediaDuration: 20, playbackRate: 2, lane: 2, layer: 3 };
test("new video tracks start full-frame with exact source range and preserve zero volume", () => {
  const result = createVisualOverlaySegment({ id: "asset", type: "video", duration: 10 }, 1, { playbackRate: 2, volume: 0 });
  assert.deepEqual(result.baseTransform, { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 });
  assert.equal(result.duration, 5);
  assert.equal(result.sourceDuration, 10);
  assert.equal(result.sourceMediaDuration, 10);
  assert.equal(result.volume, 0);
});

test("raising a video track swaps both full lanes, preserving time/source and unrelated lanes", () => {
  const segments = [
    { ...clip, id: "a", lane: 0, layer: 1 },
    { ...clip, id: "a2", lane: 0, layer: 1, start: 10 },
    { ...clip, id: "b", lane: 1, layer: 2 },
    { ...clip, id: "c", lane: 2, layer: 3 },
  ];
  const result = reorderVideoTrack(segments, "a", "up", {}, {}, 4);
  assert.equal(result.error, "");
  assert.deepEqual(result.segments.map((item) => [item.lane, item.layer]), [[1, 2], [1, 2], [0, 1], [2, 3]]);
  assert.equal(result.segments[1].start, 10);
  assert.equal(result.segments[0].sourceStart, 2);
  assert.equal(result.segments[3], segments[3]);
  assert.equal(segments[0].lane, 0);
  assert.deepEqual(reorderVideoTrack(result.segments, "a", "down", {}, {}, 4).segments, segments);
});

test("reorder honors empty track count, stops at bounds, and never alters hidden or locked tracks", () => {
  const segments = [{ ...clip, id: "a", lane: 0, layer: 1 }];
  assert.equal(reorderVideoTrack(segments, "a", "down", {}, {}, 3).segments, segments);
  assert.equal(reorderVideoTrack(segments, "a", "up", {}, {}, 2).segments, segments);
  assert.equal(reorderVideoTrack(segments, "a", "up", {}, {}, 3).segments[0].lane, 1);
  for (const locks of [{ "overlay-0": true }, { "overlay-1": true }, { overlay: true }]) {
    const result = reorderVideoTrack(segments, "a", "up", locks, {}, 3);
    assert.match(result.error, /锁定/);
    assert.equal(result.segments, segments);
  }
  for (const visibility of [{ "overlay-0": false }, { "overlay-1": false }, { overlay: false }]) {
    const result = reorderVideoTrack(segments, "a", "up", {}, visibility, 3);
    assert.match(result.error, /隐藏/);
    assert.equal(result.segments, segments);
  }
  assert.match(reorderVideoTrack([{ ...segments[0], hidden: true }], "a", "up", {}, {}, 3).error, /隐藏/);
  assert.match(reorderVideoTrack(segments, "a", "sideways", {}, {}, 3).error, /方向/);
});
test("lane identity and empty tracks survive delete, serialize and reopening", () => {
  assert.equal(compactVisualOverlayLanes([clip])[0].lane, 2);
  assert.equal(normalizeVideoTrackCount(2, [clip]), 4);
  const lanes = getVisualOverlayLanes(JSON.parse(JSON.stringify([clip])), 5);
  assert.equal(lanes.length, 4);
  assert.deepEqual(lanes.map((lane) => lane.length), [0, 0, 1, 0]);
  assert.equal(isVisualOverlayLocked(clip, { "overlay-2": true }), true);
  assert.equal(isVisualOverlayLocked(clip, { "overlay-1": true }), false);
});
test("trimming head advances source at playback rate; extending is bounded by media", () => {
  const result = trimVisualOverlaySegment(clip, 6, 8);
  assert.equal(result.start, 6);
  assert.equal(result.sourceStart, 4);
  assert.equal(result.sourceDuration, 4);
  assert.equal(result.duration, 2);
  const extended = trimVisualOverlaySegment(clip, 0, 100);
  assert.equal(extended.start, 4);
  assert.equal(extended.sourceStart, 0);
  assert.equal(extended.duration, 10);
});
test("speed retains source interval; moving retains source; layer and lane agree", () => {
  const result = updateVisualOverlayTiming(clip, { playbackRate: 0.5, start: 7, layer: 5 });
  assert.equal(result.duration, 16);
  assert.equal(result.sourceDuration, 8);
  assert.equal(result.sourceStart, 2);
  assert.equal(result.start, 7);
  assert.equal(result.lane, 4);
  assert.equal(result.layer, 5);
});
test("promotion to main track preserves source offset and static transform", () => {
  const result = createMainVisualFromOverlay({ ...clip, baseTransform: { x: 8, scale: 0.7 } });
  assert.equal(result.sourceStart, 2);
  assert.equal(result.sourceDuration, 8);
  assert.equal(result.sourceMediaDuration, 20);
  assert.equal(result.baseTransform.x, 8);
});
test("moving or lengthening clips cannot overlap, write locked/hidden tracks, or exceed track limit", () => {
  const other = { ...clip, id: "other", start: 6, lane: 3, layer: 4 };
  assert.match(getVisualOverlayMoveError([clip, other], clip.id, { layer: 4 }, {}, {}), /已有片段/);
  assert.match(getVisualOverlayMoveError([clip], clip.id, { layer: 4 }, { "overlay-3": true }, {}), /锁定/);
  assert.match(getVisualOverlayMoveError([clip], clip.id, { layer: 4 }, {}, { "overlay-3": false }), /隐藏/);
  assert.match(getVisualOverlayMoveError([clip], clip.id, { layer: 32 }, {}, {}), /32/);
  assert.equal(getVisualOverlayMoveError([clip, other], clip.id, { start: 10, layer: 4 }, {}, {}), "");
  assert.throws(() => normalizeVideoTrackCount(33), /32/);
});
