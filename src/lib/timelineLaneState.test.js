import assert from "node:assert/strict";
import test from "node:test";
import {
  filterTimedSegmentsByLaneVisibility, getTimedSegmentLaneStateKey,
  isTimedSegmentLaneLocked, isTimedSegmentLaneVisible, packTimedSegmentsIntoLanes,
} from "./timelineLaneState.js";

test("lane packing preserves preferred empty lanes and separates overlapping clips", () => {
  const clips = [{ id: "a", lane: 2, start: 0, duration: 2 }, { id: "b", lane: 2, start: 1, duration: 2 }];
  assert.deepEqual(packTimedSegmentsIntoLanes(clips, { preferredLaneKey: "lane" }).map((lane) => lane.map((clip) => clip.id)), [["b"], [], ["a"]]);
  assert.equal(getTimedSegmentLaneStateKey(clips, "a"), "audio-2");
  assert.equal(getTimedSegmentLaneStateKey(clips, "missing"), "audio");
  assert.deepEqual(clips.map((clip) => clip.lane), [2, 2], "packing must not mutate document");
});

test("global and individual lane locks and visibility retain their existing precedence", () => {
  const clips = [{ id: "a", lane: 0, start: 0, duration: 2 }, { id: "b", lane: 1, start: 0, duration: 2 }];
  assert.equal(isTimedSegmentLaneLocked(clips, "b", { "audio-1": true }), true);
  assert.equal(isTimedSegmentLaneLocked(clips, "a", { "audio-1": true }), false);
  assert.equal(isTimedSegmentLaneLocked(clips, "b", { audio: true, "audio-1": false }), true);
  assert.equal(isTimedSegmentLaneVisible(clips, "b", { "audio-1": false }), false);
  assert.deepEqual(filterTimedSegmentsByLaneVisibility(clips, { "audio-1": false }), [clips[0]]);
  assert.deepEqual(filterTimedSegmentsByLaneVisibility(clips, { audio: false, "audio-1": true }), []);
});
