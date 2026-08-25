import { useEffect, useMemo, useRef, useState } from "react";
import { FilmStrip, MusicNote, Pause, Play, X } from "@phosphor-icons/react";

import { formatTime } from "../lib/timeline.js";
import { getVideoTrackFrameSource } from "../lib/videoTrackFrames.js";
import { getSourceRangePreviewLabel, normalizeFixedSourceRange } from "../lib/sourceRangeSelection.js";

function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value));
}

export function SourceRangeDialog({
  kind = "video",
  title,
  asset,
  sourceDuration,
  outputDuration,
  initialSourceStart = 0,
  peaks = [],
  onClose,
  onConfirm,
}) {
  const trackRef = useRef(null);
  const mediaRef = useRef(null);
  const stopTimerRef = useRef(0);
  const safeSourceDuration = Math.max(0.05, Number(sourceDuration) || 0.05);
  const selectedSourceDuration = Math.min(safeSourceDuration, Math.max(0.05, Number(outputDuration) || 0.05));
  const maximumStart = Math.max(0, safeSourceDuration - selectedSourceDuration);
  const [sourceStart, setSourceStart] = useState(() => clamp(Number(initialSourceStart) || 0, 0, maximumStart));
  const [playing, setPlaying] = useState(false);
  useEffect(() => () => {
    window.clearTimeout(stopTimerRef.current);
    mediaRef.current?.pause?.();
  }, []);
  const range = normalizeFixedSourceRange({
    sourceDuration: safeSourceDuration,
    outputDuration,
    sourceStart,
    shortSourceMode: kind === "music" ? "loop" : "slow",
  });
  const rangeWidth = Math.min(100, selectedSourceDuration / safeSourceDuration * 100);
  const rangeLeft = safeSourceDuration > 0 ? range.sourceStart / safeSourceDuration * 100 : 0;
  const frames = useMemo(
    () => (asset?.trackFrames || []).slice(0, 36).map((frame) => getVideoTrackFrameSource(frame)).filter(Boolean),
    [asset?.trackFrames],
  );
  const waveform = peaks.length ? peaks.slice(0, 96) : Array.from({ length: 72 }, (_, index) => 0.22 + ((index * 17) % 55) / 100);

  const updateFromPointer = (clientX, grabOffsetPercent = rangeWidth / 2) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect) return;
    const pointerPercent = (clientX - rect.left) / Math.max(1, rect.width) * 100;
    const nextLeft = clamp(pointerPercent - grabOffsetPercent, 0, 100 - rangeWidth);
    setSourceStart(maximumStart ? nextLeft / Math.max(0.001, 100 - rangeWidth) * maximumStart : 0);
  };
  const startRangeDrag = (event) => {
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    const grabOffsetPercent = (event.clientX - rect.left) / Math.max(1, rect.width) * rangeWidth;
    const pointerId = event.pointerId;
    const move = (moveEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      moveEvent.preventDefault();
      updateFromPointer(moveEvent.clientX, grabOffsetPercent);
    };
    const finish = () => {
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", finish, true);
      window.removeEventListener("pointercancel", finish, true);
    };
    window.addEventListener("pointermove", move, { capture: true, passive: false });
    window.addEventListener("pointerup", finish, { capture: true, once: true });
    window.addEventListener("pointercancel", finish, { capture: true, once: true });
  };
  const previewSelection = async () => {
    const media = mediaRef.current;
    if (!media) return;
    window.clearTimeout(stopTimerRef.current);
    if (playing) {
      media.pause();
      setPlaying(false);
      return;
    }
    media.currentTime = range.sourceStart;
    try {
      await media.play();
      setPlaying(true);
      stopTimerRef.current = window.setTimeout(() => {
        media.pause();
        setPlaying(false);
      }, Math.max(50, range.sourceDuration / Math.max(0.25, range.playbackRate) * 1000));
    } catch {
      setPlaying(false);
    }
  };

  return (
    <div className="source-range-backdrop" onPointerDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="source-range-dialog" role="dialog" aria-modal="true" aria-labelledby="source-range-title">
        <header>
          <div><span>{kind === "music" ? "音乐截取" : "替换片段"}</span><strong id="source-range-title">{title || asset?.name || "选择素材区间"}</strong></div>
          <button type="button" onClick={onClose} aria-label="关闭"><X size={20} /></button>
        </header>

        <div className="source-range-preview">
          {kind === "music" ? (
            <><MusicNote size={42} weight="duotone" /><audio ref={mediaRef} src={asset?.src} preload="metadata" /></>
          ) : (
            <video ref={mediaRef} src={asset?.src} poster={asset?.thumbnail} muted playsInline preload="metadata" />
          )}
        </div>

        <div
          ref={trackRef}
          className={`source-range-track is-${kind}`}
          onPointerDown={(event) => {
            if (event.target.closest?.(".source-range-window")) return;
            updateFromPointer(event.clientX);
          }}
        >
          <div className="source-range-media-strip" aria-hidden="true">
            {kind === "music" ? waveform.map((peak, index) => (
              <i key={index} style={{ height: `${Math.max(10, Math.min(100, Number(peak) * 100))}%` }} />
            )) : frames.length ? frames.map((src, index) => <img key={`${src}-${index}`} src={src} alt="" />) : (
              <span><FilmStrip size={26} />{asset?.name || "视频素材"}</span>
            )}
          </div>
          <div className="source-range-shade is-left" style={{ width: `${rangeLeft}%` }} />
          <div className="source-range-shade is-right" style={{ left: `${rangeLeft + rangeWidth}%` }} />
          <button
            type="button"
            className="source-range-window"
            style={{ left: `${rangeLeft}%`, width: `${rangeWidth}%` }}
            onPointerDown={startRangeDrag}
            aria-label="拖动选择素材位置"
          ><i /><i /></button>
        </div>

        <input
          className="source-range-slider"
          type="range"
          min="0"
          max={Math.max(0.001, maximumStart)}
          step="0.01"
          value={sourceStart}
          onChange={(event) => setSourceStart(Number(event.target.value))}
          aria-label="素材开始时间"
        />

        <div className="source-range-summary">
          <span>成片片段：<strong>{formatTime(Number(outputDuration) || 0)}</strong></span>
          <span>素材截取：<strong>{formatTime(range.sourceStart)}～{formatTime(range.sourceEnd)}</strong></span>
          {range.fillMode !== "none" ? <em>{range.fillMode === "loop" ? "源音乐不足时自动循环" : "源视频较短，自动保持成片时长"}</em> : null}
        </div>

        <footer>
          <button type="button" className="source-range-preview-button" onClick={previewSelection}>
            {playing ? <Pause size={17} weight="fill" /> : <Play size={17} weight="fill" />}
            {getSourceRangePreviewLabel(kind, playing)}
          </button>
          <div><button type="button" onClick={onClose}>取消</button><button type="button" className="is-primary" onClick={() => onConfirm(range)}>确认使用</button></div>
        </footer>
      </section>
    </div>
  );
}
