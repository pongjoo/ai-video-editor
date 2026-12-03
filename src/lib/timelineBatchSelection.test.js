import assert from "node:assert/strict";
import test from "node:test";

import {
  buildTimelineBatchDeletePlan,
  filterTimelineItemsByDeletePlan,
} from "./timelineBatchSelection.js";

test("selected visual clips include their explicit captions and independent voice clips", () => {
  const plan = buildTimelineBatchDeletePlan({
    selectionKeys: new Set(["image:visual-a", "image:visual-c"]),
    visualSegments: [
      { id: "visual-a", duration: 2 },
      { id: "visual-b", duration: 3 },
      { id: "visual-c", duration: 4 },
    ],
    captionSegments: [
      { id: "caption-a-1", visualSegmentId: "visual-a", audioSegmentId: "voice-a", start: 0, end: 1 },
      { id: "caption-a-2", visualSegmentId: "visual-a", audioSegmentId: "", start: 1, end: 2 },
      { id: "caption-b", visualSegmentId: "visual-b", audioSegmentId: "voice-b", start: 2, end: 5 },
      { id: "caption-c", visualSegmentId: "visual-c", audioSegmentId: "voice-c", start: 5, end: 9 },
    ],
    audioSegments: [
      { id: "voice-a", visualSegmentId: "visual-a" },
      { id: "voice-b", visualSegmentId: "visual-b" },
      { id: "voice-c", visualSegmentId: "visual-c" },
    ],
  });

  assert.deepEqual([...plan.image].sort(), ["visual-a", "visual-c"]);
  assert.deepEqual([...plan.caption].sort(), ["caption-a-1", "caption-a-2", "caption-c"]);
  assert.deepEqual([...plan.audio].sort(), ["voice-a", "voice-c"]);
});

test("legacy captions without visualSegmentId are inferred from visual time ranges", () => {
  const plan = buildTimelineBatchDeletePlan({
    selectionKeys: new Set(["image:visual-b"]),
    visualSegments: [
      { id: "visual-a", duration: 2 },
      { id: "visual-b", duration: 3 },
    ],
    captionSegments: [
      { id: "caption-a", start: 0, end: 2 },
      { id: "caption-b-1", start: 2, end: 3.5, audioSegmentId: "voice-b" },
      { id: "caption-b-2", start: 3.5, end: 5 },
    ],
    audioSegments: [{ id: "voice-b", start: 2, duration: 3 }],
  });

  assert.deepEqual([...plan.caption].sort(), ["caption-b-1", "caption-b-2"]);
  assert.deepEqual([...plan.audio], ["voice-b"]);
});

test("explicit cross-track selection is merged with linked deletion and filters each collection", () => {
  const plan = buildTimelineBatchDeletePlan({
    selectionKeys: new Set(["image:visual-a", "caption:caption-extra", "music:music-a"]),
    visualSegments: [{ id: "visual-a", duration: 2 }, { id: "visual-b", duration: 2 }],
    captionSegments: [
      { id: "caption-a", visualSegmentId: "visual-a", start: 0, end: 2 },
      { id: "caption-extra", visualSegmentId: "visual-b", start: 2, end: 4 },
    ],
    audioSegments: [],
  });

  assert.deepEqual(
    filterTimelineItemsByDeletePlan({
      visualSegments: [{ id: "visual-a" }, { id: "visual-b" }],
      captionSegments: [{ id: "caption-a" }, { id: "caption-extra" }],
      musicSegments: [{ id: "music-a" }, { id: "music-b" }],
    }, plan),
    {
      visualSegments: [{ id: "visual-b" }],
      captionSegments: [],
      musicSegments: [{ id: "music-b" }],
    },
  );
});

test("linked captions and voices remain untouched when their tracks are locked", () => {
  const plan = buildTimelineBatchDeletePlan({
    selectionKeys: new Set(["image:visual-a"]),
    visualSegments: [{ id: "visual-a", duration: 2 }],
    captionSegments: [{ id: "caption-a", visualSegmentId: "visual-a", audioSegmentId: "voice-a", start: 0, end: 2 }],
    audioSegments: [{ id: "voice-a", visualSegmentId: "visual-a" }],
    lockedTracks: { caption: true, audio: true },
  });

  assert.deepEqual([...plan.image], ["visual-a"]);
  assert.deepEqual([...plan.caption], []);
  assert.deepEqual([...plan.audio], []);
});

test("deleting visuals or selecting voices cannot delete a locked individual voice lane", () => {
  const audioSegments = [{ id: "voice-locked", lane: 1, start: 0, duration: 2, visualSegmentId: "visual-a" }];
  const plan = buildTimelineBatchDeletePlan({
    selectionKeys: new Set(["image:visual-a", "audio:voice-locked"]),
    visualSegments: [{ id: "visual-a", duration: 2 }],
    captionSegments: [{ id: "caption-a", visualSegmentId: "visual-a", audioSegmentId: "voice-locked", start: 0, end: 2 }],
    audioSegments,
    lockedTracks: { "audio-1": true },
  });
  assert.deepEqual([...plan.image], ["visual-a"]);
  assert.deepEqual([...plan.audio], []);
});

test("cross-type selection deletes only selected timeline objects, preserving source library and input arrays", () => {
  const collections = {
    visualSegments: [{ id: "v1", assetId: "source-video", duration: 2 }, { id: "v2", assetId: "source-video", duration: 2 }],
    visualOverlaySegments: [{ id: "o1", assetId: "source-video" }],
    captionSegments: [{ id: "c1", visualSegmentId: "v2" }, { id: "c2", visualSegmentId: "v2" }],
    audioSegments: [{ id: "a1" }, { id: "a2" }],
    musicSegments: [{ id: "m1" }, { id: "m2" }],
    userAssets: [{ id: "source-video", src: "/original-video.mp4" }],
  };
  const before = structuredClone(collections);
  const plan = buildTimelineBatchDeletePlan({
    ...collections,
    selectionKeys: new Set(["image:v1", "overlay:o1", "caption:c1", "audio:a1", "music:m1"]),
  });
  const result = filterTimelineItemsByDeletePlan(collections, plan);
  assert.deepEqual(Object.fromEntries(Object.entries(result).map(([key, items]) => [key, items.map((item) => item.id)])), {
    visualSegments: ["v2"], visualOverlaySegments: [], captionSegments: ["c2"],
    audioSegments: ["a2"], musicSegments: ["m2"], userAssets: ["source-video"],
  });
  assert.deepEqual(collections, before, "original state remains available to undo history");
  assert.equal(result.userAssets, collections.userAssets, "source media must not be deleted");
});
