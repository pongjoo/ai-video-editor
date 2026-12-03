import {useEffect, useRef, useState} from 'react';
import {cancelEditorRender, isEditorRenderActive, readEditorRender, readEditorRenderEngines, requestEditorRender} from '../lib/editorRenderBridge.js';

export function useHostRender(bridge) {
  const [job, setJob] = useState(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [engine, setEngine] = useState('legacy');
  const [engines, setEngines] = useState(null);
  const [engineError, setEngineError] = useState('');
  const busyRef = useRef(false);
  const mounted = useRef(true);
  const storageKey = `jijiang-render-intent:${bridge.sessionId}`;
  const [pending, setPending] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem(storageKey) || 'null'); } catch { return null; }
  });
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    const controller = new AbortController();
    readEditorRenderEngines(bridge.sessionId, {signal: controller.signal}).then(value => {
      if (!controller.signal.aborted) { setEngines(value); setEngineError(''); }
    }).catch(failure => { if (!controller.signal.aborted) setEngineError(failure.message); });
    return () => controller.abort();
  }, [bridge.sessionId]);
  const renderId = job?.id || bridge.latestRenderId;
  const terminal = Boolean(job && !isEditorRenderActive(job));
  useEffect(() => {
    if (!renderId || terminal) return undefined;
    let disposed = false, timer;
    const controller = new AbortController();
    const poll = async () => {
      try {
        const latest = await readEditorRender(bridge.sessionId, renderId, {signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)])});
        if (disposed) return;
        setJob(latest); setError('');
        if (isEditorRenderActive(latest)) timer = setTimeout(poll, 1500);
      } catch (failure) {
        if (disposed) return;
        setError(`状态连接中断，正在重连：${failure.message}`);
        timer = setTimeout(poll, 4000);
      }
    };
    void poll();
    return () => { disposed = true; clearTimeout(timer); controller.abort(); };
  }, [bridge.sessionId, renderId, terminal]);

  const remember = value => {
    // Persist before submission so a lost response can only replay this intent.
    if (value) sessionStorage.setItem(storageKey, JSON.stringify(value));
    else sessionStorage.removeItem(storageKey);
    setPending(value);
  };
  const submit = async mode => {
    if (busyRef.current || isEditorRenderActive(job)) return;
    busyRef.current = true; setSubmitting(true); setError('');
    try {
      let intent = pending;
      if (!intent) {
        const saved = await bridge.handleSaveToHost();
        if (!saved) throw new Error('工程未保存成功，未提交渲染；请检查保存提示');
        intent = {key: crypto.randomUUID(), revision: saved.revision, mode, engine};
        remember(intent);
      }
      const created = await requestEditorRender(bridge.sessionId, intent);
      remember(null);
      if (mounted.current) setJob(created);
    } catch (failure) {
      if (failure.status >= 400 && failure.status < 500) remember(null);
      if (mounted.current) setError(`${failure.message}${failure.status ? '' : '。若提交结果未知，请点击“恢复提交”，不会重复创建任务'}`);
    } finally {
      busyRef.current = false;
      if (mounted.current) setSubmitting(false);
    }
  };
  const cancel = async () => {
    try { setJob(await cancelEditorRender(bridge.sessionId, job.id)); setError(''); }
    catch (failure) { setError(`取消未确认：${failure.message}`); }
  };
  return {job, error, pending, submitting, submit, cancel, engine, setEngine, engines, engineError,
    active: isEditorRenderActive(job) || Boolean(bridge.latestRenderId && !job)};
}
