// Shared by browser archive creation and the dependency-free Node planner.
export const RENDER_RATIO_SIZES = Object.freeze({
  '16:9': {width: 1280, height: 720}, '9:16': {width: 720, height: 1280},
  '1:1': {width: 1080, height: 1080}, '4:5': {width: 864, height: 1080},
});
export function renderFrameForProject(project) {
  const fallback = RENDER_RATIO_SIZES[project.ratioId] || RENDER_RATIO_SIZES['16:9'];
  return Object.fromEntries(['width', 'height'].map(key => {
    const value = Number(project.renderSettings?.[key] ?? fallback[key]);
    if (!Number.isFinite(value) || value < 2 || value > 7680) throw new Error('输出画幅无效');
    return [key, Math.round(value / 2) * 2];
  }));
}
export function visibleRenderCaptions(project) {
  return project.captionsEnabled === false || project.trackVisibility?.caption === false
    ? [] : (project.captionSegments || []).filter(item => !item.hidden && String(item.text || '').trim());
}
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().filter(key => value[key] !== undefined).map(key => [key, canonical(value[key])]));
  return value;
}
export function captionRenderSignature(project, frame) {
  // Canonical layout description, not an authentication hash.
  return JSON.stringify(canonical({version: 1, frame, segments: visibleRenderCaptions(project),
    size: project.captionSize ?? 14, style: project.captionStyle || {},
    position: project.captionPosition || 'bottom', placement: project.captionPlacement || {x: 50,y: 78}}));
}
export function validatedCaptionLayers(project, media, frame, extractedFiles) {
  const captions = visibleRenderCaptions(project);
  if (!captions.length) return [];
  const fail = () => { throw Object.assign(new Error('字幕图层缺失或已过期，请在精编页面重新保存工程后渲染'), {code: 'CAPTION_LAYERS_STALE'}); };
  const saved = media.captionRender;
  if (!saved || saved.version !== 1 || saved.width !== frame.width || saved.height !== frame.height || saved.signature !== captionRenderSignature(project, frame)) fail();
  if (!Array.isArray(saved.layers) || saved.layers.length !== captions.length || captions.length > 200) fail();
  const ids = new Set();
  const sorted = [...captions].sort((a, b) => a.start - b.start);
  if (sorted.some((caption, index) => index && caption.start < sorted[index - 1].end)) {
    throw Object.assign(new Error('暂不支持时间重叠的多条字幕，请调整字幕时间后再渲染'), {code: 'UNSUPPORTED_RENDER_FEATURE'});
  }
  return captions.map((caption, index) => {
    const layer = saved.layers[index];
    if (!caption.id || ids.has(caption.id) || layer.id !== caption.id || layer.start !== caption.start || layer.end !== caption.end || !Number.isFinite(caption.start) || !Number.isFinite(caption.end) || caption.start < 0 || caption.end <= caption.start || !layer.path?.endsWith('.png') || !extractedFiles.get(layer.path)) fail();
    ids.add(caption.id);
    return {...layer, file: extractedFiles.get(layer.path)};
  });
}
