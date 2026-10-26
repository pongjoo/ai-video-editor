import assert from 'node:assert/strict';
import test from 'node:test';
import { captionRenderSignature } from './captionRenderContract.js';
import { buildFfmpegRenderPlan } from './projectRenderPlan.js';

const frame = { width: 64, height: 64 };
function fixture() {
  const project = { captionsEnabled: true, captionSize: 14, captionStyle: { fontId: 'default' },
    captionSegments: [{ id: 'caption1', text: '字幕', start: 0.1, end: 0.8 }],
    visualSegments: [{ id: 'v', type: 'video', duration: 1 }] };
  return { project, settings: frame, extractedFiles: new Map([['v.mp4', '/v.mp4'], ['c.png', '/c.png']]),
    media: { visuals: [{ id: 'v', path: 'v.mp4' }], captionRender: { version: 1, ...frame,
      signature: captionRenderSignature(project, frame), layers: [{ id: 'caption1', start: 0.1, end: 0.8, path: 'c.png' }] } } };
}
test('saved caption layers overlay only within their exact interval', () => {
  const plan = buildFfmpegRenderPlan(fixture());
  assert.match(plan.args.join(' '), /overlay=.*gte\(t,0.1\)\*lt\(t,0.8\)/);
});
test('text, font, position or output size changes reject stale raster layers', () => {
  for (const change of [p => p.captionSegments[0].text = '修改', p => p.captionStyle.fontId = 'different', p => p.captionPlacement = {x: 20,y: 40}]) {
    const data = fixture(); change(data.project);
    assert.throws(() => buildFfmpegRenderPlan(data), {code: 'CAPTION_LAYERS_STALE'});
  }
  const data = fixture(); data.settings.width = 128;
  assert.throws(() => buildFfmpegRenderPlan(data), {code: 'CAPTION_LAYERS_STALE'});
});
test('missing, duplicated and mismatched layers fail closed', () => {
  for (const change of [d => d.media.captionRender.layers = [], d => d.media.captionRender.layers.push(d.media.captionRender.layers[0]), d => d.media.captionRender.layers[0].end = 0.9, d => d.extractedFiles.delete('c.png')]) {
    const data = fixture(); change(data);
    assert.throws(() => buildFfmpegRenderPlan(data), {code: 'CAPTION_LAYERS_STALE'});
  }
});
