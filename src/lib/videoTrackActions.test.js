import test from "node:test";
import assert from "node:assert/strict";
import { createTimelineClipboardActions } from "./timelineClipboardActions.js";
import { createTimelineCutActions } from "./timelineCutActions.js";

const clip = { id: "clip", src: "blob:test", name: "Test", type: "video", lane: 2, layer: 3, start: 1, duration: 4, sourceStart: 2, sourceDuration: 8, playbackRate: 2 };
function overlayContext(locks = {}) {
  let items = [clip];
  const d = { selectedTrack: "overlay", selectedVisualOverlayId: clip.id, visualOverlaySegments: items, trackLocks: locks, notify() {}, t: (key) => key, currentTime: 3, setSelectedVisualOverlayId() {}, setVisualOverlaySegments: (value) => { items = typeof value === "function" ? value(items) : value; } };
  return { d, getItems: () => items };
}
test("locked video lane blocks single delete, duplicate and cut independently", () => {
  for (const action of ["handleDeleteTrack", "handleDuplicateTrack"]) {
    const context = overlayContext({ "overlay-2": true });
    createTimelineClipboardActions(context.d)[action]();
    assert.equal(context.getItems().length, 1);
  }
  const context = overlayContext({ "overlay-2": true });
  createTimelineCutActions(context.d).handleCutTrack();
  assert.equal(context.getItems().length, 1);
});
test("duplicate uses a new independent lane with coherent layer", () => {
  const context = overlayContext();
  createTimelineClipboardActions(context.d).handleDuplicateTrack();
  const copy = context.getItems()[1];
  assert.equal(copy.lane, 3);
  assert.equal(copy.layer, 4);
});
test("cut keeps exact source ranges and same video lane", () => {
  const context = overlayContext();
  createTimelineCutActions(context.d).handleCutTrack();
  const [left, right] = context.getItems();
  assert.equal(left.sourceDuration, 4);
  assert.equal(right.sourceStart, 6);
  assert.equal(right.sourceDuration, 4);
  assert.equal(left.lane, 2);
  assert.equal(right.lane, 2);
});
test("deleting linked source audio marks that visual source disabled", () => {
  let saved;
  createTimelineClipboardActions({ selectedTrack: "source", trackLocks: {}, sourceAudioLinked: true, selectedSourceAudioSegmentId: "clip", visualSegments: [clip], linkedSourceAudioSegments: [clip], commitVisualSegments: (items) => { saved = items; }, clearSourceAudioTrack() {}, setSelectedSourceAudioSegmentId() {} }).handleDeleteTrack();
  assert.equal(saved[0].sourceAudioDisabled, true);
});
