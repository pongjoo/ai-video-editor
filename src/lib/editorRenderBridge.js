import { EditorSessionBridgeError } from './editorSessionBridge.js';
export const isEditorRenderActive = job => ['queued', 'running', 'cancel_requested'].includes(job?.status);
const renderIdPattern = /^render_editor_[a-f0-9]{64}$/;
async function request(sessionId, suffix, init, {fetchImpl = globalThis.fetch, signal} = {}) {
  if (!/^editor_[a-f0-9]{32}$/.test(sessionId)) throw new Error('精编会话 ID 无效');
  const response = await fetchImpl(`/api/editor-sessions/${sessionId}/renders${suffix}`, {...init, credentials: 'same-origin', cache: 'no-store', signal: signal || AbortSignal.timeout(30000)});
  const result = await response.json();
  if (!response.ok) throw new EditorSessionBridgeError(result.message || '精编渲染请求失败', {code: result.code, status: response.status});
  if (result.session_id !== sessionId || !renderIdPattern.test(result.id) || !Number.isInteger(result.revision) || result.revision < 1 || !['queued','running','cancel_requested','cancelled','failed','completed'].includes(result.status) || (result.video_url && result.video_url !== `/api/renders/${result.id}/media`)) throw new Error('精编任务返回结构无效');
  return result;
}
export function requestEditorRender(sessionId, intent, options) {
  return request(sessionId, '', {method: 'POST', headers: {'Content-Type': 'application/json', 'Idempotency-Key': intent.key}, body: JSON.stringify({expected_revision: intent.revision, mode: intent.mode, engine: intent.engine || 'legacy'})}, options);
}
export async function readEditorRenderEngines(sessionId, {fetchImpl = globalThis.fetch, signal} = {}) {
  if (!/^editor_[a-f0-9]{32}$/.test(sessionId)) throw new Error('精编会话 ID 无效');
  const response = await fetchImpl(`/api/editor-sessions/${sessionId}/render-engines`, {credentials: 'same-origin', cache: 'no-store', signal: signal || AbortSignal.timeout(15000)});
  const result = await response.json();
  if (!response.ok) throw new EditorSessionBridgeError(result.message || '无法查询渲染引擎', {code: result.code, status: response.status});
  if (typeof result.concat?.available !== 'boolean') throw new Error('渲染引擎状态返回结构无效');
  return result;
}
function jobSuffix(id) {
  if (!renderIdPattern.test(id)) throw new Error('精编任务 ID 无效');
  return `/${id}`;
}
export const readEditorRender = (sessionId, id, options) => request(sessionId, jobSuffix(id), {}, options);
export const cancelEditorRender = (sessionId, id, options) => request(sessionId, `${jobSuffix(id)}/cancel`, {method: 'POST'}, options);
