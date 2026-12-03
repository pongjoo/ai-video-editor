import { normalizeVisualKeyframes, resolveVisualTransform, upsertVisualKeyframe } from "./visualEffects.js";
import { createVisualSegment } from "./timeline.js";
import { normalizeVectorDesign } from "./vectorDesign.js";
import { normalizeVisualClipAnimation } from "./visualClipAnimations.js";
import { normalizeSubjectEffect } from "./subjectEffects.js";
import {getContainedVisualSize} from './visualComposition.js';

export const DEFAULT_OVERLAY_SECONDS = 5;
export const MAX_VIDEO_TRACKS = 32;

export function getVisualOverlayLane(segment) {
  return Number.isInteger(segment?.lane) && segment.lane >= 0
    ? segment.lane : Math.max(0, Math.round(Number(segment?.layer) || 1) - 1);
}

export function normalizeVideoTrackCount(count, segments = []) {
  const result = Math.max(1, Math.floor(Number(count) || 1), ...segments.map((segment) => getVisualOverlayLane(segment) + 2));
  if (!Number.isFinite(result) || result > MAX_VIDEO_TRACKS) throw new RangeError(`视频轨道最多 ${MAX_VIDEO_TRACKS} 条，请减少轨道后再打开或导出`);
  return result;
}

export function getVisualOverlayLanes(segments = [], count = 1) {
  const lanes = Array.from({ length: normalizeVideoTrackCount(count, segments) - 1 }, () => []);
  for (const segment of segments) lanes[getVisualOverlayLane(segment)].push(segment);
  return lanes;
}

export function isVisualOverlayLocked(segment, locks = {}) {
  return Boolean(locks.overlay || locks[`overlay-${getVisualOverlayLane(segment)}`]);
}

// Stable lane ids are also the lock keys. Removing a clip must not renumber tracks.

export function compactVisualOverlayLanes(segments = []) {
  return segments.map((segment) => {
    const lane = getVisualOverlayLane(segment);
    if (segment.lane === lane && segment.layer === lane + 1) return segment;
    return { ...segment, lane, layer: lane + 1 };
  });
}

/** Swap whole adjacent tracks, not only the focused clip's paint order. */
export function reorderVideoTrack(segments, id, direction, locks = {}, visibility = {}, count = 1) {
  const source = segments.find((segment) => segment.id === id);
  if (!source) return { segments, error: "所选视频片段已不存在" };
  const delta = direction === "up" || direction === 1 ? 1 : direction === "down" || direction === -1 ? -1 : 0;
  if (!delta) return { segments, error: "无效的视频轨道移动方向" };
  const from = getVisualOverlayLane(source);
  const to = from + delta;
  let trackCount;
  try { trackCount = normalizeVideoTrackCount(count, segments); }
  catch (error) { return { segments, error: error.message }; }
  if (to < 0 || to >= trackCount - 1) return { segments, error: "" };
  if (locks.overlay || locks[`overlay-${from}`] || locks[`overlay-${to}`]) {
    return { segments, error: "相邻视频轨道已锁定，无法交换层级" };
  }
  if (visibility.overlay === false || visibility[`overlay-${from}`] === false || visibility[`overlay-${to}`] === false
    || segments.some((segment) => segment.hidden === true && [from, to].includes(getVisualOverlayLane(segment)))) {
    return { segments, error: "相邻视频轨道已隐藏，请先显示该轨道" };
  }
  return {
    error: "",
    segments: segments.map((segment) => {
      const lane = getVisualOverlayLane(segment);
      if (lane !== from && lane !== to) return segment;
      const nextLane = lane === from ? to : from;
      return { ...segment, lane: nextLane, layer: nextLane + 1 };
    }),
  };
}

export function reorderSingleVisualOverlayLane(segments = [], segmentId, fromLane, toLane) {
  const sourceLane = Math.max(0, Number(fromLane) || 0);
  const targetLane = Math.max(0, Number(toLane) || 0);
  if (sourceLane === targetLane) return segments;
  return segments.map((segment) => {
    const lane = Math.max(0, Number(segment.lane) || 0);
    if (segment.id === segmentId) return { ...segment, lane: targetLane, layer: targetLane + 1 };
    if (sourceLane < targetLane && lane > sourceLane && lane <= targetLane) {
      return { ...segment, lane: lane - 1, layer: lane };
    }
    if (targetLane < sourceLane && lane >= targetLane && lane < sourceLane) {
      return { ...segment, lane: lane + 1, layer: lane + 2 };
    }
    return segment;
  });
}

function toAspectRatio(value, fallback = 1) {
  if (typeof value === "string") {
    const [width, height] = value.split("/").map(Number);
    if (width > 0 && height > 0) return width / height;
  }
  const ratio = Number(value);
  return Number.isFinite(ratio) && ratio > 0 ? ratio : fallback;
}

export function getVisualOverlayContainBox(overlay, frameAspectRatio) {
  const sourceAspectRatio = overlay?.width > 0 && overlay?.height > 0
    ? overlay.width / overlay.height
    : 1;
  const frameRatio = toAspectRatio(frameAspectRatio);
  if (sourceAspectRatio >= frameRatio) {
    return { widthPercent: 100, heightPercent: (frameRatio / sourceAspectRatio) * 100 };
  }
  return { widthPercent: (sourceAspectRatio / frameRatio) * 100, heightPercent: 100 };
}

export function getVisualOverlayPixelBox(overlay, frameSize) {
  return getContainedVisualSize(overlay,frameSize);
}

export function createVisualOverlaySegment(asset, start = 0, options = {}) {
  const playbackRate = Math.max(0.25, Math.min(4, Number(options.playbackRate ?? asset?.playbackRate) || 1));
  const availableSource = Math.max(0, Number(asset?.sourceDuration ?? asset?.duration) || 0);
  const duration = Math.max(0.1, Number(options.duration) || (asset?.type === "video" && availableSource ? availableSource / playbackRate : Number(asset?.duration)) || DEFAULT_OVERLAY_SECONDS);
  const baseTransform = {
    x: 0,
    y: 0,
    scale: 1,
    rotation: 0,
    opacity: 1,
    ...(options.baseTransform || {}),
  };
  return {
    id: options.id || `overlay-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    assetId: asset?.id || "",
    name: asset?.name || "视频片段",
    nameKey: asset?.nameKey || "",
    type: asset?.type === "video" ? "video" : "image",
    kind: asset?.kind || "",
    src: asset?.src || "",
    blob: asset?.blob,
    generatedBy: asset?.generatedBy || "",
    generationMetadata: asset?.generationMetadata ? { ...asset.generationMetadata } : undefined,
    width: Number(asset?.width) || 0,
    height: Number(asset?.height) || 0,
    trackFrames: Array.isArray(asset?.trackFrames) ? asset.trackFrames : [],
    trackFrameDuration: Math.max(
      0,
      Number(asset?.trackFrameDuration ?? asset?.sourceDuration ?? asset?.duration) || 0,
    ),
    sourceStart: Math.max(0, Number(asset?.sourceStart) || 0),
    sourceDuration: asset?.type === "video" ? duration * playbackRate : availableSource,
    sourceMediaDuration: Math.max(0, Number(asset?.sourceMediaDuration ?? asset?.trackFrameDuration) || (Math.max(0, Number(asset?.sourceStart) || 0) + availableSource)),
    playbackRate,
    start: Math.max(0, Number(start) || 0),
    duration,
    muted: options.muted === true,
    volume: Math.max(0, Math.min(1, Number.isFinite(Number(options.volume)) ? Number(options.volume) : 1)),
    layer: getVisualOverlayLane(options) + 1,
    lane: getVisualOverlayLane(options),
    baseTransform,
    keyframes: normalizeVisualKeyframes(options.keyframes || []),
    mask: {
      type: "none",
      feather: 0,
      inverted: false,
      ...(options.mask || {}),
    },
    animation: normalizeVisualClipAnimation(options.animation),
    filterId: typeof options.filterId === "string" ? options.filterId : "none",
    ...(options.subjectEffect || asset?.subjectEffect ? {
      subjectEffect: normalizeSubjectEffect(options.subjectEffect || asset.subjectEffect),
    } : {}),
    ...(asset?.kind === "vector" || asset?.vectorBody ? {
      vectorBody: asset?.vectorBody || "",
      vectorBackground: asset?.vectorBackground || "transparent",
      vectorColorSlots: asset?.vectorColorSlots,
      vectorDesign: normalizeVectorDesign(options.vectorDesign || asset?.vectorDesign),
    } : {}),
  };
}

export function createMainVisualFromOverlay(overlay) {
  if (!overlay?.src) return null;
  return {
    ...createVisualSegment(overlay.duration, {
    assetId: overlay.assetId,
    name: overlay.name,
    nameKey: overlay.nameKey,
    kind: overlay.kind,
    type: overlay.type,
    src: overlay.src,
    blob: overlay.blob,
    generatedBy: overlay.generatedBy,
    generationMetadata: overlay.generationMetadata,
    width: overlay.width,
    height: overlay.height,
    duration: overlay.duration,
    trackFrames: overlay.trackFrames,
    vectorBody: overlay.vectorBody,
    vectorBackground: overlay.vectorBackground,
    vectorColorSlots: overlay.vectorColorSlots,
    vectorDesign: overlay.vectorDesign,
    playbackRate: overlay.playbackRate,
    }),
    sourceStart: overlay.sourceStart,
    sourceDuration: overlay.sourceDuration,
    sourceMediaDuration: overlay.sourceMediaDuration,
    baseTransform: overlay.baseTransform,
    mask: overlay.mask,
    animation: overlay.animation,
    filterId: overlay.filterId,
    ...(overlay.subjectEffect ? { subjectEffect: normalizeSubjectEffect(overlay.subjectEffect) } : {}),
  };
}

/** Trim timeline edges while keeping their source frames aligned, including sped-up clips. */
export function trimVisualOverlaySegment(segment, requestedStart, requestedEnd) {
  const rate = segment.type === "video" ? Math.max(0.25, Math.min(4, Number(segment.playbackRate) || 1)) : 1;
  const initialStart = Math.max(0, Number(segment.start) || 0);
  const sourceStart = Math.max(0, Number(segment.sourceStart) || 0);
  const earliestStart = segment.type === "video" ? Math.max(0, initialStart - sourceStart / rate) : 0;
  const start = Math.max(earliestStart, Math.min(Number(requestedStart), Number(requestedEnd) - 0.1));
  const nextSourceStart = Math.max(0, sourceStart + (start - initialStart) * rate);
  const mediaDuration = Number(segment.sourceMediaDuration) || Number(segment.trackFrameDuration) || sourceStart + (Number(segment.sourceDuration) || segment.duration * rate);
  const maxDuration = segment.type === "video" ? Math.max(0.1, (mediaDuration - nextSourceStart) / rate) : Infinity;
  const duration = Math.max(0.1, Math.min(maxDuration, Number(requestedEnd) - start));
  return { ...segment, start, duration, ...(segment.type === "video" ? { sourceStart: nextSourceStart, sourceDuration: duration * rate, sourceMediaDuration: mediaDuration } : {}) };
}

export function updateVisualOverlayTiming(segment, patch = {}) {
  const oldRate = Math.max(0.25, Math.min(4, Number(segment.playbackRate) || 1));
  const playbackRate = Math.max(0.25, Math.min(4, Number(patch.playbackRate ?? oldRate) || 1));
  const sourceDuration = Number(segment.sourceDuration) || segment.duration * oldRate;
  const next = { ...segment, ...patch, playbackRate };
  if (patch.layer !== undefined) next.lane = Math.max(0, Math.round(Number(patch.layer) || 1) - 1);
  if (patch.lane !== undefined) next.lane = Math.max(0, Math.round(Number(patch.lane) || 0));
  next.layer = getVisualOverlayLane(next) + 1;
  next.start = Math.max(0, Number(next.start) || 0);
  if (segment.type === "video") {
    next.duration = patch.duration !== undefined ? Math.max(0.1, Number(patch.duration) || 0.1) : sourceDuration / playbackRate;
    return trimVisualOverlaySegment(next, next.start, next.start + next.duration);
  }
  return next;
}

/** Empty message means this timing update preserves all per-track invariants. */
export function getVisualOverlayMoveError(segments, id, patch = {}, locks = {}, visibility = {}) {
  const source = segments.find((segment) => segment.id === id);
  if (!source) return "所选视频片段已不存在";
  if (isVisualOverlayLocked(source, locks)) return "当前视频轨道已锁定";
  const candidate = updateVisualOverlayTiming(source, patch);
  const lane = getVisualOverlayLane(candidate);
  if (!Number.isFinite(lane) || lane >= MAX_VIDEO_TRACKS - 1) return `视频轨道最多 ${MAX_VIDEO_TRACKS} 条`;
  if (isVisualOverlayLocked(candidate, locks)) return "目标视频轨道已锁定";
  if (visibility.overlay === false || visibility[`overlay-${lane}`] === false) return "目标视频轨道已隐藏，请先显示该轨道";
  if (segments.some((item) => item.id !== id && getVisualOverlayLane(item) === lane
    && candidate.start < item.start + item.duration - 0.001
    && item.start < candidate.start + candidate.duration - 0.001)) return "目标视频轨道的该时间段已有片段，请调整时间或选择空轨道";
  return "";
}

export function getActiveVisualOverlays(segments = [], time = 0) {
  return segments
    .filter((segment) => segment.hidden !== true && time >= segment.start && time < segment.start + segment.duration)
    .sort((left, right) => (left.layer || 1) - (right.layer || 1));
}

export function resolveVisualOverlayTransform(overlay, localTime = 0) {
  return resolveVisualTransform(
    overlay?.keyframes,
    Math.max(0, Number(localTime) || 0),
    overlay?.baseTransform,
  );
}

export function updateVisualOverlayTransform(segment, localTime, transform) {
  return {
    ...segment,
    keyframes: upsertVisualKeyframe(segment?.keyframes, Math.max(0, Number(localTime) || 0), transform),
  };
}

export function snapVisualOverlayTransform(transform, threshold = 1.6) {
  const scale = Math.max(0.08, Number(transform?.scale) || 1);
  const targetsX = [
    { value: 0, guide: "center-x" },
    { value: -50 + scale * 50, guide: "left" },
    { value: 50 - scale * 50, guide: "right" },
  ];
  const targetsY = [
    { value: 0, guide: "center-y" },
    { value: -50 + scale * 50, guide: "top" },
    { value: 50 - scale * 50, guide: "bottom" },
  ];
  const snapAxis = (value, targets) => targets.reduce((best, target) => {
    const distance = Math.abs(value - target.value);
    return distance <= threshold && distance < best.distance ? { ...target, distance } : best;
  }, { value, guide: "", distance: Infinity });
  const x = snapAxis(Number(transform?.x) || 0, targetsX);
  const y = snapAxis(Number(transform?.y) || 0, targetsY);
  return { transform: { ...transform, x: x.value, y: y.value }, guides: [x.guide, y.guide].filter(Boolean) };
}

export function getVisualOverlayPreset(id) {
  const presets = {
    "top-left": { x: -29, y: -27, scale: 0.32, rotation: 0, opacity: 1 },
    "top-right": { x: 29, y: -27, scale: 0.32, rotation: 0, opacity: 1 },
    "bottom-left": { x: -29, y: 27, scale: 0.32, rotation: 0, opacity: 1 },
    "bottom-right": { x: 29, y: 27, scale: 0.32, rotation: 0, opacity: 1 },
    center: { x: 0, y: 0, scale: 0.5, rotation: 0, opacity: 1 },
    full: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
  };
  return presets[id] ? { ...presets[id] } : null;
}
