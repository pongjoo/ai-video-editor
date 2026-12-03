import test from 'node:test';
import assert from 'node:assert/strict';
import { requestEditorRender, readEditorRender, cancelEditorRender, readEditorRenderEngines } from './editorRenderBridge.js';
const session = `editor_${'a'.repeat(32)}`, id = `render_editor_${'b'.repeat(64)}`;
const job = {id, session_id: session, revision: 2, status: 'queued', mode: 'final', progress: 0, video_url: ''};
test('submit uses immutable revision and replays the same explicit intent key', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push([url, init]); return Response.json(job); };
  for (let i=0; i<2; i++) await requestEditorRender(session, {revision: 2, mode: 'final', key: 'same-intent'}, {fetchImpl});
  assert.equal(calls[0][1].headers['Idempotency-Key'], calls[1][1].headers['Idempotency-Key']);
  assert.deepEqual(JSON.parse(calls[0][1].body), {expected_revision: 2, mode: 'final', engine: 'legacy'});
});
test('concat choice survives immutable intent replay', async () => {
  const calls = [];
  const intent = {revision: 2, mode: 'preview', engine: 'concat', key: 'concat-intent'};
  const fetchImpl = async (url, init) => { calls.push(init); return Response.json({...job, engine: 'concat'}); };
  await requestEditorRender(session, intent, {fetchImpl});
  await requestEditorRender(session, intent, {fetchImpl});
  assert.equal(calls[0].body, calls[1].body);
  assert.equal(JSON.parse(calls[0].body).engine, 'concat');
});
test('runtime availability is read only and rejects invalid status', async () => {
  const runtime = {legacy: {available: true}, concat: {available: false, version: '', error: '未配置'}};
  assert.deepEqual(await readEditorRenderEngines(session, {fetchImpl: async (_, init) => {
    assert.equal(init.cache, 'no-store');
    assert.equal(init.method, undefined);
    return Response.json(runtime);
  }}), runtime);
  await assert.rejects(readEditorRenderEngines(session, {fetchImpl: async () => Response.json({concat: {available: 'yes'}})}), /结构/);
});
test('polling rejects another session and untrusted media URL', async () => {
  for (const invalid of [{...job, session_id: 'other'}, {...job, video_url: 'https://untrusted.invalid/file'}]) {
    await assert.rejects(readEditorRender(session, id, {fetchImpl: async () => Response.json(invalid)}), /结构/);
  }
});
test('cancel preserves structured backend errors', async () => {
  await assert.rejects(cancelEditorRender(session, id, {fetchImpl: async () => Response.json({code: 'NOT_FOUND',message: '任务不存在'}, {status: 404})}), error => error.code === 'NOT_FOUND' && error.message === '任务不存在');
});
