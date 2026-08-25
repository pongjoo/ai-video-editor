import { getCaptionScript, getImageThumbnailCount, getVisualSegmentsTotal } from "./timeline.js";
import { countTimelineBatchDeletePlan, filterTimelineItemsByDeletePlan } from "./timelineBatchSelection.js";

export function createTimelineBatchDeleteActions(d) {
  const handleDeleteTimelineSelection = (plan) => {
    const removedCount = countTimelineBatchDeletePlan(plan);
    if (!removedCount) return false;
    const next = filterTimelineItemsByDeletePlan({
      visualSegments: d.visualSegments,
      visualOverlaySegments: d.visualOverlaySegments,
      stickerSegments: d.stickerSegments,
      captionSegments: d.captionSegments,
      audioSegments: d.audioSegments,
      musicSegments: d.musicSegments,
    }, plan);

    if (plan.image.size) {
      d.setVisualSegments(next.visualSegments);
      const nextDuration = getVisualSegmentsTotal(next.visualSegments);
      d.setImageDuration(nextDuration);
      d.setImageClipCount(next.visualSegments.length ? getImageThumbnailCount(nextDuration) : 0);
      d.setSelectedVisualSegmentId("");
      d.setCurrentVisualAsset(next.visualSegments[0] ?? null);
    }
    if (plan.overlay.size) {
      d.setVisualOverlaySegments(next.visualOverlaySegments);
      d.setSelectedVisualOverlayId("");
    }
    if (plan.sticker.size) {
      d.setStickerSegments(next.stickerSegments);
      d.setSelectedStickerSegmentId("");
    }
    if (plan.caption.size || plan.audio.size) {
      const captions = next.captionSegments.map((caption) => (
        plan.audio.has(caption.audioSegmentId) || plan.audio.has(caption.detachedAudioSegmentId)
          ? { ...caption, audioSegmentId: "", detachedAudioSegmentId: "" }
          : caption
      ));
      d.setCaptionSegments(captions);
      d.setScript(getCaptionScript(captions));
      d.setSelectedSegmentId("");
    }
    if (plan.audio.size) {
      d.audioSegments
        .filter((segment) => plan.audio.has(segment.id))
        .forEach((segment) => {
          d.audioSegmentRefs.current.get(segment.id)?.pause?.();
          if (segment.url) URL.revokeObjectURL(segment.url);
        });
      d.setAudioSegments(next.audioSegments);
      d.setSelectedAudioSegmentId("");
    }
    if (plan.source.size) {
      if (d.sourceAudioLinked) {
        d.setVisualSegments((segments) => segments.map((segment) => (
          plan.source.has(segment.id) ? { ...segment, sourceAudioDisabled: true } : segment
        )));
      } else if (plan.source.has("source-audio")) {
        d.clearSourceAudioTrack("");
      }
      d.setSelectedSourceAudioSegmentId("");
    }
    if (plan.music.size) {
      if (next.musicSegments.length) {
        d.setMusicSegments(next.musicSegments);
        d.setMusicStart(Math.min(...next.musicSegments.map((segment) => segment.start)));
      } else {
        d.clearMusicTrack("");
      }
      d.setSelectedMusicSegmentId("");
    }
    d.notify(`已删除 ${removedCount} 个片段`);
    return true;
  };

  return { handleDeleteTimelineSelection };
}

