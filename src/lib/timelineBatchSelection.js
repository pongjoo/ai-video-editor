import { isTimedSegmentLaneLocked } from "./timelineLaneState.js";

const TRACK_COLLECTIONS = {
  image: "visualSegments",
  overlay: "visualOverlaySegments",
  sticker: "stickerSegments",
  caption: "captionSegments",
  audio: "audioSegments",
  music: "musicSegments",
};

function createDeletePlan() {
  return {
    image: new Set(),
    overlay: new Set(),
    sticker: new Set(),
    caption: new Set(),
    source: new Set(),
    audio: new Set(),
    music: new Set(),
  };
}

function addSelectionKeys(plan, selectionKeys, lockedTracks) {
  for (const rawKey of selectionKeys || []) {
    const key = String(rawKey || "");
    const separator = key.indexOf(":");
    if (separator <= 0) continue;
    const track = key.slice(0, separator);
    const id = key.slice(separator + 1);
    if (id && plan[track] && !lockedTracks?.[track]) plan[track].add(id);
  }
}

function getVisualRanges(visualSegments) {
  let cursor = 0;
  return (visualSegments || []).map((segment) => {
    const start = cursor;
    const duration = Math.max(0, Number(segment?.duration) || 0);
    cursor += duration;
    return { id: segment.id, start, end: cursor };
  });
}

function legacyCaptionBelongsToRange(caption, range) {
  if (!range || caption?.visualSegmentId) return false;
  const start = Number(caption?.start);
  const end = Number(caption?.end);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return false;
  const epsilon = 0.002;
  return start >= range.start - epsilon && end <= range.end + epsilon;
}

export function buildTimelineBatchDeletePlan({
  selectionKeys,
  visualSegments = [],
  captionSegments = [],
  audioSegments = [],
  lockedTracks = {},
} = {}) {
  const plan = createDeletePlan();
  addSelectionKeys(plan, selectionKeys, lockedTracks);
  const canDeleteAudio = (id) => !isTimedSegmentLaneLocked(audioSegments, id, lockedTracks);
  for (const id of plan.audio) {
    if (!canDeleteAudio(id)) plan.audio.delete(id);
  }

  if (!plan.image.size) return plan;

  const selectedVisualRanges = getVisualRanges(visualSegments)
    .filter((range) => plan.image.has(range.id));

  for (const caption of captionSegments) {
    const explicitlyLinked = caption?.visualSegmentId && plan.image.has(caption.visualSegmentId);
    const inferredLegacyLink = selectedVisualRanges.some((range) => legacyCaptionBelongsToRange(caption, range));
    if (!lockedTracks.caption && (explicitlyLinked || inferredLegacyLink)) plan.caption.add(caption.id);
  }

  const retainedCaptionAudioIds = new Set(
    captionSegments
      .filter((caption) => !plan.caption.has(caption.id))
      .map((caption) => caption.audioSegmentId)
      .filter(Boolean),
  );
  for (const caption of captionSegments) {
    if (
      plan.caption.has(caption.id)
      && caption.audioSegmentId
      && !retainedCaptionAudioIds.has(caption.audioSegmentId)
    ) {
      if (canDeleteAudio(caption.audioSegmentId)) plan.audio.add(caption.audioSegmentId);
    }
  }
  for (const audio of audioSegments) {
    if (canDeleteAudio(audio.id) && audio?.visualSegmentId && plan.image.has(audio.visualSegmentId)) {
      plan.audio.add(audio.id);
    }
  }

  return plan;
}

export function filterTimelineItemsByDeletePlan(collections, plan) {
  const next = {};
  for (const [name, items] of Object.entries(collections || {})) {
    const track = Object.entries(TRACK_COLLECTIONS).find(([, collection]) => collection === name)?.[0];
    const deletedIds = track ? plan?.[track] : null;
    next[name] = Array.isArray(items) && deletedIds?.size
      ? items.filter((item) => !deletedIds.has(item.id))
      : items;
  }
  return next;
}

export function countTimelineBatchDeletePlan(plan) {
  return Object.values(plan || {}).reduce((total, ids) => total + (ids?.size || 0), 0);
}
