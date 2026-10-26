import { captionRenderSignature, renderFrameForProject, visibleRenderCaptions } from './captionRenderContract.js';
import { ensureCaptionFontLoaded, resolveCaptionStyleForSegment } from './captionFonts.js';
import { drawCaptionLayout, getCaptionTextLayout, positionCaptionLayout, resolveCaptionSegmentPlacement } from './captionLayout.js';

/** Rasterize with the exact canvas layout used by preview, at export resolution. */
export async function createCaptionRenderAssets(project) {
  const captions = visibleRenderCaptions(project);
  if (!captions.length) return null;
  if (captions.length > 200) throw new Error('单个精编工程暂支持最多 200 条字幕');
  const frame = renderFrameForProject(project);
  const canvas = document.createElement('canvas');
  canvas.width = frame.width; canvas.height = frame.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('浏览器无法绘制字幕图层');
  const layers = [];
  for (const segment of captions) {
    const style = resolveCaptionStyleForSegment(project.captionStyle, segment);
    await ensureCaptionFontLoaded(style.fontId, segment.text);
    context.clearRect(0, 0, frame.width, frame.height);
    const layout = getCaptionTextLayout({context, text: segment.text, captionSize: project.captionSize, captionStyle: style, renderFrame: frame});
    const placement = resolveCaptionSegmentPlacement(segment, project.captionPlacement || project.captionPosition);
    drawCaptionLayout(context, layout, positionCaptionLayout(layout, placement));
    const blob = await new Promise((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('字幕图层生成失败')), 'image/png'));
    layers.push({id: segment.id, start: segment.start, end: segment.end, blob});
  }
  return {version: 1, ...frame, signature: captionRenderSignature(project, frame), layers};
}
