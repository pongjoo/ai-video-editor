import { RENDER_RATIO_SIZES as RATIO_SIZES, validatedCaptionLayers } from './captionRenderContract.js';
import {isVideoLayerVisible} from './visualComposition.js';
import {validatedVisualTransform, visualLayerFilter} from './visualCompositionFilters.js';

function renderError(code, message) {
  return Object.assign(new Error(message), { code });
}

function evenDimension(value, fallback, name) {
  const number = value == null ? fallback : Number(value);
  if (!Number.isFinite(number) || number < 2 || number > 7680) throw renderError("INVALID_RENDER_SETTINGS", `${name} must be between 2 and 7680`);
  return Math.max(2, Math.round(number / 2) * 2);
}

function bounded(value, fallback, minimum, maximum, name, code = "INVALID_SOURCE_RANGE") {
  const number = value == null ? fallback : Number(value);
  if (!Number.isFinite(number) || number < minimum || number > maximum) throw renderError(code, `${name} must be between ${minimum} and ${maximum}`);
  return number;
}

function sourceRange(segment, label, { audio = false } = {}) {
  const duration = finitePositive(segment.duration, `${label} duration`);
  const rate = bounded(segment.playbackRate, 1, 0.25, 4, `${label} playbackRate`);
  const start = bounded(segment.sourceStart, 0, 0, 86400, `${label} sourceStart`);
  const span = bounded(segment.sourceDuration, duration * rate, 0.000001, 86400, `${label} sourceDuration`);
  const fill = segment.sourceFillMode || "none";
  if (!["none", audio ? "loop" : "hold-last-frame"].includes(fill)) throw renderError("UNSUPPORTED_RENDER_FEATURE", `${label}: sourceFillMode ${fill}`);
  if (fill === "none" && Math.abs(span - duration * rate) > 0.001) throw renderError("INVALID_SOURCE_RANGE", `${label}: sourceDuration must equal duration * playbackRate`);
  if (segment.sourceMediaDuration != null) {
    const mediaDuration = bounded(segment.sourceMediaDuration, undefined, 0.000001, 86400, `${label} sourceMediaDuration`);
    if (start + span > mediaDuration + 0.001) throw renderError("INVALID_SOURCE_RANGE", `${label}: selected source range exceeds the media duration`);
  }
  return { duration, rate, start, span, fill };
}

function finitePositive(value, name) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) throw renderError("INVALID_PROJECT", `${name} must be greater than zero`);
  return number;
}

function atempoChain(rate) {
  const filters = [];
  let remaining = rate;
  while (remaining > 2) { filters.push("atempo=2"); remaining /= 2; }
  while (remaining < 0.5) { filters.push("atempo=0.5"); remaining /= 0.5; }
  filters.push(`atempo=${remaining.toFixed(6)}`);
  return filters.join(",");
}

function assertSupportedProject(project) {
  const unsupported = [];
  if (project.trackVisibility?.sticker !== false && (project.stickerSegments || []).length) unsupported.push("stickers");
  if (project.selectedFilterId && project.selectedFilterId !== "none") unsupported.push(`filter ${project.selectedFilterId}`);
  if (project.trackVisibility?.source!==false && project.sourceAudioSpatialEffect && project.sourceAudioSpatialEffect!=='original') unsupported.push('source audio spatial effects');
  for(const item of project.visualOverlaySegments||[]) {
    const lane=item.lane ?? (item.layer??1)-1;
    if(!Number.isInteger(lane)||lane<0||lane>30||!Number.isInteger(item.layer??lane+1)||(item.layer??lane+1)<1||(item.layer??lane+1)>31) throw renderError('INVALID_PROJECT',`Video track ${item.id}: invalid track number (maximum 32 tracks)`);
  }
  for (const item of project.visualSegments || []) {
    if (item.transition?.id && !["none", "fade"].includes(item.transition.id)) unsupported.push(`transition ${item.transition.id} on ${item.id}`);
  }
  const main = project.trackVisibility?.image === false ? [] : project.visualSegments || [];
  const overlays = (project.visualOverlaySegments || []).filter(item=>isVideoLayerVisible(item,project.trackVisibility));
  for (const item of [...main,...overlays]) {
    validatedVisualTransform(item);
    const maskUnsupported=item.mask?.type && item.mask.type!=='none' && (main.includes(item) || item.mask.type!=='rectangle' || item.mask.feather || item.mask.inverted);
    if (item.keyframes?.length || maskUnsupported || (item.filter && item.filter !== "none") || (item.filterId && item.filterId !== "none") || item.effects?.length || item.vision || item.speedCurve?.enabled || item.smartFrame?.enabled || item.colorGrade || item.animation?.enabled || item.subjectEffect?.enabled || item.cinematicDepth?.enabled || item.photoParallax?.enabled || item.clickRipple?.enabled || item.kind==='vector') unsupported.push(`visual effects on ${item.id}`);
  }
  if (unsupported.length) {
    throw renderError("UNSUPPORTED_RENDER_FEATURE", `Headless render does not yet support: ${[...new Set(unsupported)].join(", ")}`);
  }
}

function resolveVisualPath(segment, media, extractedFiles) {
  const entry = (media.visuals || []).find((item) => [segment.id, segment.archiveMediaId, segment.assetId].includes(item.id));
  const path = entry?.path ? extractedFiles.get(entry.path) : null;
  if (!path) throw renderError("MISSING_MEDIA", `Portable media is missing for visual clip: ${segment.id}`);
  return path;
}

function addAudioTrack({ args, filters, inputs, segments, mediaEntry, mediaEntries = [], extractedFiles, duration, prefix, defaultVolume = 1 }) {
  if (!segments.length) return [];
  return segments.map((segment, index) => {
    const segmentEntry = mediaEntries.find((entry) => [segment.id, segment.archiveMediaId].includes(entry.id)) || mediaEntry;
    const path = segmentEntry?.path ? extractedFiles.get(segmentEntry.path) : null;
    if (!path) throw renderError("MISSING_MEDIA", `Portable media is missing for ${prefix} clip: ${segment.id}`);
    const inputIndex = inputs.count++;
    args.push("-i", path);
    const range = sourceRange(segment, `${prefix} ${segment.id}`, { audio: true });
    const start = bounded(segment.start, 0, 0, 86400, `${prefix} start`);
    const volume = bounded(segment.volume, defaultVolume, 0, 4, `${prefix} volume`);
    const fadeIn = bounded(segment.fadeIn, 0, 0, range.duration, `${prefix} fadeIn`);
    const fadeOut = bounded(segment.fadeOut, 0, 0, range.duration, `${prefix} fadeOut`);
    if (segment.reversed || segment.speedCurve?.enabled || (segment.spatialEffect && segment.spatialEffect !== "original")) throw renderError("UNSUPPORTED_RENDER_FEATURE", `${prefix} ${segment.id}: audio effects`);
    const label = `${prefix}${index}`;
    const tempo = Math.abs(range.rate - 1) < 1e-6 ? "" : `${atempoChain(range.rate)},`;
    const loop = range.fill === "loop" ? `aloop=loop=-1:size=${Math.max(1, Math.round(range.span * 48000))},` : "";
    const fades = `${fadeIn ? `afade=t=in:st=0:d=${fadeIn},` : ""}${fadeOut ? `afade=t=out:st=${range.duration - fadeOut}:d=${fadeOut},` : ""}`;
    filters.push(`[${inputIndex}:a]aresample=48000,atrim=start=${range.start}:duration=${range.span},asetpts=PTS-STARTPTS,${loop}${tempo}apad,atrim=duration=${range.duration},volume=${volume},${fades}adelay=${Math.round(start * 1000)}:all=1,apad,atrim=duration=${duration}[${label}]`);
    return `[${label}]`;
  });
}

export function buildFfmpegRenderPlan({ project, media = {}, extractedFiles, settings = {} }) {
  if (!(extractedFiles instanceof Map)) throw renderError("INVALID_ARGUMENT", "extractedFiles must be a Map");
  if (!project || typeof project !== "object") throw renderError("INVALID_PROJECT", "project must be an object");
  assertSupportedProject(project || {});
  const visuals = project.visualSegments || [];
  const overlaySegments = project.visualOverlaySegments || [];
  if (!visuals.length && !overlaySegments.length) throw renderError("EMPTY_TIMELINE", "Headless render requires at least one visual clip");
  const ratio = RATIO_SIZES[project.ratioId] || RATIO_SIZES["16:9"];
  const width = evenDimension(settings.width, ratio.width, "width");
  const height = evenDimension(settings.height, ratio.height, "height");
  const frameRate = bounded(settings.frameRate, 30, 1, 60, "frameRate", "INVALID_RENDER_SETTINGS");
  if (!Number.isInteger(frameRate)) throw renderError("INVALID_RENDER_SETTINGS", "frameRate must be an integer");
  const crf = bounded(settings.crf, 18, 0, 51, "crf", "INVALID_RENDER_SETTINGS");
  const preset = settings.preset || "medium";
  if (!["ultrafast", "superfast", "veryfast", "faster", "fast", "medium", "slow", "slower", "veryslow"].includes(preset)) throw renderError("INVALID_RENDER_SETTINGS", "Unsupported encoder preset");
  const fitMode = project.fitMode || "contain";
  if (!["cover", "contain", "fill"].includes(fitMode)) throw renderError("UNSUPPORTED_RENDER_FEATURE", `fitMode ${fitMode}`);
  const mainDuration = visuals.reduce((sum, segment) => sum + finitePositive(segment.duration, `Visual clip ${segment.id} duration`), 0);
  const timedEnd = segment => bounded(segment.start,0,0,86400,`Clip ${segment.id} start`)+finitePositive(segment.duration,`Clip ${segment.id} duration`);
  const sourceSegments=project.sourceAudioSegments || (media.sourceAudio && project.sourceAudioDuration>0 ? [{id:'source-audio',start:project.sourceAudioStart||0,duration:project.sourceAudioDuration,sourceDuration:project.sourceAudioDuration}] : []);
  const duration = Math.max(mainDuration,...overlaySegments.map(timedEnd),...sourceSegments.map(timedEnd),...(project.audioSegments||[]).map(timedEnd),...(project.musicSegments||[]).map(timedEnd),...(project.captionSegments||[]).map(item=>Number(item.end)||0));
  if (duration>86400) throw renderError('INVALID_PROJECT','Timeline exceeds 24 hours');
  // Quantize cumulative boundaries, not each span independently: otherwise
  // fractional-frame rounding accumulates and shifts audio/captions after cuts.
  let boundarySeconds = 0;
  let boundaryFrames = 0;
  const clipFrames = visuals.map(segment => {
    boundarySeconds += Number(segment.duration);
    const endFrame = Math.round(boundarySeconds * frameRate);
    const count = endFrame - boundaryFrames;
    boundaryFrames = endFrame;
    if (count < 1) throw renderError("INVALID_SOURCE_RANGE", `Visual clip ${segment.id}: duration is shorter than one output frame`);
    return count;
  });
  const args = ["-hide_banner", "-y"];
  const filters = [];
  const inputs = { count: 0 };
  const mainAudio=[];
  const videoLabels = visuals.map((segment, index) => {
    if (project.trackVisibility?.image===false || segment.hidden) {
      filters.push(`color=c=black:s=${width}x${height}:r=${frameRate}:d=${clipFrames[index]/frameRate},settb=AVTB[v${index}]`);
      return `[v${index}]`;
    }
    const path = resolveVisualPath(segment, media, extractedFiles);
    const clipDuration = Number(segment.duration);
    if (!["video", "image"].includes(segment.type)) throw renderError("UNSUPPORTED_RENDER_FEATURE", `Visual clip ${segment.id}: ${segment.type}`);
    const inputIndex = inputs.count++;
    if (segment.type === "image") args.push("-loop", "1", "-t", String(clipDuration), "-i", path);
    else args.push("-i", path);
    const entry=(media.visuals||[]).find(item=>[segment.id,segment.archiveMediaId,segment.assetId].includes(item.id));
    const range = segment.type === "video" ? sourceRange({...segment,sourceMediaDuration:entry?.mediaDuration??segment.sourceMediaDuration}, `Visual clip ${segment.id}`) : null;
    const extractedAudio=Boolean(media.sourceAudio && (Number.isFinite(segment.sourceAudioOffset) || (project.sourceAudioAssetId && segment.assetId===project.sourceAudioAssetId) || sourceSegments.some(item=>item.id===segment.id)));
    if(range && entry?.hasAudio && !segment.sourceAudioDisabled && !segment.muted && !extractedAudio) {
      const start=clipFrames.slice(0,index).reduce((sum,count)=>sum+count,0)/frameRate;
      filters.push(`[${inputIndex}:a]atrim=start=${range.start}:duration=${range.span},asetpts=PTS-STARTPTS,${atempoChain(range.rate)},apad,atrim=duration=${clipFrames[index]/frameRate},adelay=${Math.round(start*1000)}:all=1,apad,atrim=duration=${duration}[mainaudio${index}]`);
      mainAudio.push(`[mainaudio${index}]`);
    }
    const trim = range ? `trim=start=${range.start}:duration=${range.span},setpts=(PTS-STARTPTS)/${range.rate},` : "setpts=PTS-STARTPTS,";
    const hold = range?.fill === "hold-last-frame" ? `tpad=stop_mode=clone:stop_duration=${clipDuration},` : "";
    const fit = fitMode === "cover" ? `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}`
      : fitMode === "contain" ? `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:black`
        : `scale=${width}:${height}`;
    const changed=Object.entries(segment.baseTransform||{}).some(([key,value])=>value!==(['scale','opacity'].includes(key)?1:0));
    const prepared=changed?`prepared${index}`:`v${index}`;
    filters.push(`[${inputIndex}:v]${trim}${hold}${fit},fps=${frameRate},tpad=stop_mode=clone:stop=1,trim=end_frame=${clipFrames[index]},setpts=N/(${frameRate}*TB),setsar=1,settb=AVTB,format=yuv420p[${prepared}]`);
    if(changed) {
      const layer=visualLayerFilter(segment,{width,height},{fullFrame:true});
      filters.push(`[${prepared}]${layer.filter}[transformed${index}]`);
      filters.push(`color=c=black:s=${width}x${height}:r=${frameRate}:d=${clipFrames[index]/frameRate},settb=AVTB[canvas${index}]`);
      filters.push(`[canvas${index}][transformed${index}]overlay=x='${layer.x}':y='${layer.y}':format=auto:shortest=1,format=yuv420p[v${index}]`);
    }
    return `[v${index}]`;
  });
  const transitions = visuals.map((segment, index) => {
    if (!segment.transition?.id || segment.transition.id === "none") return 0;
    const next = visuals[index + 1];
    if (!next) throw renderError("INVALID_TRANSITION_TARGET", `Visual clip ${segment.id}: transition requires a following clip`);
    const requested = bounded(segment.transition.duration, 0.5, 0.1, 86400, `Transition on ${segment.id}`);
    return Math.min(requested, clipFrames[index] / frameRate, clipFrames[index + 1] / frameRate);
  });
  // Match the editor's tail-overlay transition: show the next clip's head
  // during the current tail, then play the next complete clip. Do not shorten
  // the timeline (ordinary sequential xfade would shift captions and audio).
  const fullLabels = videoLabels.map((label, index) => {
    const previousDuration = transitions[index - 1] || 0;
    if (!previousDuration) return label;
    filters.push(`${label}split=2[full${index}][headsource${index}]`);
    filters.push(`[headsource${index}]trim=duration=${previousDuration},setpts=PTS-STARTPTS[head${index}]`);
    return `[full${index}]`;
  });
  const outputLabels = fullLabels.map((label, index) => {
    if (!transitions[index]) return label;
    const clipDuration = clipFrames[index] / frameRate;
    const offset = Number((clipDuration - transitions[index]).toFixed(9));
    filters.push(`${label}[head${index + 1}]xfade=transition=fade:duration=${transitions[index]}:offset=${offset},trim=end_frame=${clipFrames[index]},setpts=PTS-STARTPTS[transition${index}]`);
    return `[transition${index}]`;
  });
  if(outputLabels.length) {
    filters.push(`${outputLabels.join("")}concat=n=${outputLabels.length}:v=1:a=0,tpad=stop_mode=add:stop_duration=${Math.max(0,duration-mainDuration)}:color=black,trim=duration=${duration}[basevideo]`);
  } else filters.push(`color=c=black:s=${width}x${height}:r=${frameRate}:d=${duration},settb=AVTB[basevideo]`);
  const captionLayers = validatedCaptionLayers(project, media, { width, height }, extractedFiles);
  let videoLabel = 'basevideo';
  const overlayAudio=[];
  overlaySegments.filter(segment=>isVideoLayerVisible(segment,project.trackVisibility))
    .sort((a,b)=>(a.layer||1)-(b.layer||1)).forEach((segment,index)=>{
      if(!['video','image'].includes(segment.type)) throw renderError('UNSUPPORTED_RENDER_FEATURE',`Video track ${segment.id}: ${segment.type}`);
      const path=resolveVisualPath(segment,media,extractedFiles);
      const entry=(media.visuals||[]).find(item=>[segment.id,segment.archiveMediaId,segment.assetId].includes(item.id));
      const range=segment.type==='video'?sourceRange({...segment,sourceMediaDuration:entry?.mediaDuration??segment.sourceMediaDuration},`Video track ${segment.id}`):null;
      const start=bounded(segment.start,0,0,86400,`Video track ${segment.id} start`);
      const startFrame=Math.round(start*frameRate),endFrame=Math.round((start+segment.duration)*frameRate);
      if(endFrame<=startFrame) throw renderError('INVALID_SOURCE_RANGE',`Video track ${segment.id}: shorter than one output frame`);
      const inputIndex=inputs.count++;
      if(segment.type==='image') args.push('-loop','1','-t',String(segment.duration));
      args.push('-i',path);
      const source={...segment,width:entry?.width||segment.width,height:entry?.height||segment.height};
      const layer=visualLayerFilter(source,{width,height});
      const trim=range?`trim=start=${range.start}:duration=${range.span},setpts=(PTS-STARTPTS)/${range.rate},`:'setpts=PTS-STARTPTS,';
      const hold=range?.fill==='hold-last-frame'?`tpad=stop_mode=clone:stop_duration=${segment.duration},`:'';
      filters.push(`[${inputIndex}:v]${trim}${hold}fps=${frameRate},tpad=stop_mode=clone:stop=1,trim=end_frame=${endFrame-startFrame},setpts=N/(${frameRate}*TB),${layer.filter},settb=AVTB,setpts=PTS+${startFrame/frameRate}/TB[layer${index}]`);
      filters.push(`[${videoLabel}][layer${index}]overlay=x='${layer.x}':y='${layer.y}':enable='gte(t,${startFrame/frameRate})*lt(t,${endFrame/frameRate})':eof_action=pass:repeatlast=0:format=auto[composite${index}]`);
      videoLabel=`composite${index}`;
      if(range && segment.muted!==true && entry?.hasAudio) {
        const volume=bounded(segment.volume,1,0,4,`Video track ${segment.id} volume`);
        filters.push(`[${inputIndex}:a]atrim=start=${range.start}:duration=${range.span},asetpts=PTS-STARTPTS,${atempoChain(range.rate)},apad,atrim=duration=${segment.duration},volume=${volume},adelay=${Math.round(start*1000)}:all=1,apad,atrim=duration=${duration}[layeraudio${index}]`);
        overlayAudio.push(`[layeraudio${index}]`);
      }
    });
  captionLayers.forEach((layer, index) => {
    const inputIndex = inputs.count++;
    args.push('-i', layer.file);
    filters.push(`[${inputIndex}:v]format=rgba[caption${index}]`);
    filters.push(`[${videoLabel}][caption${index}]overlay=0:0:enable='gte(t,${layer.start})*lt(t,${layer.end})':eof_action=repeat[captioned${index}]`);
    videoLabel = `captioned${index}`;
  });
  filters.push(`[${videoLabel}]null[vout]`);

  const visible = project.trackVisibility || {};
  const audioLabels = [...mainAudio,...overlayAudio];
  if(visible.source!==false) audioLabels.push(...addAudioTrack({args,filters,inputs,segments:sourceSegments,mediaEntry:media.sourceAudio,extractedFiles,duration,prefix:'source',defaultVolume:bounded(project.sourceAudioVolume,1,0,4,'sourceAudioVolume')}));
  if (visible.audio !== false) audioLabels.push(...addAudioTrack({ args, filters, inputs, segments: project.audioSegments || [], mediaEntry: media.audio, mediaEntries: media.audioSegments || [], extractedFiles, duration, prefix: "voice" }));
  if (visible.music !== false) audioLabels.push(...addAudioTrack({ args, filters, inputs, segments: project.musicSegments || [], mediaEntry: media.music, extractedFiles, duration, prefix: "music", defaultVolume: bounded(project.musicVolume, 0.35, 0, 4, "musicVolume") }));
  if (audioLabels.length) filters.push(`${audioLabels.join("")}amix=inputs=${audioLabels.length}:duration=longest:normalize=0,atrim=duration=${duration}[aout]`);

  args.push("-filter_complex", filters.join(";"), "-map", "[vout]");
  if (audioLabels.length) args.push("-map", "[aout]", "-c:a", "aac", "-b:a", "192k");
  else args.push("-an");
  args.push("-c:v", "libx264", "-preset", preset, "-crf", String(crf), "-pix_fmt", "yuv420p", "-r", String(frameRate), "-t", String(duration), "-movflags", "+faststart");
  return { args, duration, width, height, frameRate, hasAudio: audioLabels.length > 0 };
}
