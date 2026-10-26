import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHostCaptionFonts, ensureCaptionFontLoaded, getCaptionFontsForLanguage } from './captionFonts.js';
test('host font catalog accepts only content-addressed local font files', () => {
  const id = 'a'.repeat(64);
  registerHostCaptionFonts([{id, family: 'Custom Chinese', display_name: '自定义字体', file_url: `/api/fonts/${id}/file`},
    {id: 'b'.repeat(64), family: 'unsafe', file_url: 'https://evil.invalid/font.ttf'}]);
  assert.ok(getCaptionFontsForLanguage('zh').some(font => font.id === `host-${id}` && font.label === '自定义字体'));
  assert.ok(!getCaptionFontsForLanguage('zh').some(font => font.family === 'unsafe'));
});
test('unknown font must not silently render the default font', async () => {
  await assert.rejects(ensureCaptionFontLoaded('missing-custom-font', '字幕'), /字体/);
});
