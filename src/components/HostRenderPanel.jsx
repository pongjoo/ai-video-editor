import {useEffect, useRef, useState} from 'react';
import {useHostRender} from '../hooks/useHostRender.js';
import './HostRenderPanel.css';

const STATUS = {queued: '等待渲染', running: '后台合成', cancel_requested: '正在取消', cancelled: '已取消', failed: '渲染失败', completed: '已完成'};
export default function HostRenderPanel({bridge}) {
  const render = useHostRender(bridge);
  const [open, setOpen] = useState(false);
  const dialog = useRef(null);
  useEffect(() => { if (open) dialog.current?.showModal(); else dialog.current?.close(); }, [open]);
  const busy = render.submitting || render.active || bridge.state === 'saving' || bridge.state === 'loading' || bridge.revision < 1;
  const selectedEngine = render.pending ? render.pending.engine || 'legacy' : render.engine;
  const concatUnavailable = selectedEngine === 'concat' && !render.engines?.concat?.available;
  return <>
    <button className="host-render-trigger" type="button" onClick={() => setOpen(true)}>
      {render.active ? `${STATUS[render.job?.status] || '恢复任务'} ${Math.round(render.job?.progress || 0)}%` : '巨匠预览 / 出片'}
    </button>
    <dialog className="host-render-dialog" ref={dialog} onCancel={() => setOpen(false)} aria-labelledby="host-render-title">
      <header><h2 id="host-render-title">精编预览与正式出片</h2><button type="button" onClick={() => setOpen(false)} aria-label="关闭渲染面板">关闭</button></header>
      <p>先保存当前工程，再由后台渲染。复用已有素材与配音，不生成新文案或 TTS（语音合成）。新成品独立入库，原成品不变。</p>
      {selectedEngine === 'legacy' ? <p>已支持：多视频轨道、裁短、恒速、静态位置/缩放/旋转/透明度、矩形裁剪、视频原声、淡化转场与静态字幕。曲线变速、关键帧、贴纸及复杂效果暂不支持，后台会明确指出。</p> : <p>按当前已保存工程提交 Concat 渲染。不支持的时间线能力会明确报错，请保留原工程。</p>}
      <label>渲染引擎 <select value={selectedEngine} disabled={busy || Boolean(render.pending)} onChange={event => render.setEngine(event.target.value)}>
        <option value="legacy">现有渲染引擎</option>
        <option value="concat">Concat 渲染引擎</option>
      </select></label>
      {selectedEngine === 'concat' ? <p role="status">{render.engines?.concat?.available ? `Concat 已就绪${render.engines.concat.version ? ` · ${render.engines.concat.version}` : ''}` : render.engineError || (render.engines?.concat?.error ? `Concat 未配置或不可用（${render.engines.concat.error}）` : 'Concat 尚未配置或正在检查，暂不能提交')}</p> : null}
      {(bridge.warnings || []).map((warning, index) => <p key={index} role="note" className="host-render-error">工程提示：{warning}</p>)}
      <div className="host-render-actions">
        <button type="button" disabled={busy || Boolean(render.pending)} onClick={bridge.handleSaveToHost}>仅保存工程 · R{bridge.revision}</button>
        {render.pending ? <button type="button" disabled={busy} onClick={() => render.submit(render.pending.mode)}>恢复提交（同一任务）</button> : <>
          <button type="button" disabled={busy || concatUnavailable} onClick={() => render.submit('preview')}>保存并生成高精度预览</button>
          <button type="button" disabled={busy || concatUnavailable} onClick={() => render.submit('final')}>保存并生成精编成品</button>
        </>}
      </div>
      {render.submitting || bridge.state === 'saving' ? <p role="status">正在保存工程与字幕图层，请稍候…</p> : null}
      {render.job ? <section aria-live="polite">
        <strong>R{render.job.revision} · {render.job.engine === 'concat' ? 'Concat' : '现有引擎'} · {render.job.mode === 'preview' ? '预览缓存' : '正式成品'} · {STATUS[render.job.status]}</strong>
        <progress max="100" value={render.job.progress || 0} aria-label="精编渲染进度" />
        <p>{render.job.stage} · {Math.round(render.job.progress || 0)}%</p>
        {render.active ? <button type="button" disabled={render.job.status === 'cancel_requested'} onClick={render.cancel}>取消当前渲染</button> : null}
        {render.job.error_message ? <p className="host-render-error" role="alert">{render.job.error_message}（{render.job.error_code}）</p> : null}
        {render.job.video_url ? <>
          <video key={render.job.id} src={render.job.video_url} controls preload="metadata" />
          <a href={render.job.video_url} download={`精编-R${render.job.revision}.mp4`}>下载此版本</a>
          <p>{render.job.mode === 'final' ? '已加入主系统“成品库”，保留原项目 / 批次 / Run 归属。' : '预览为实际后台合成结果，进入生成缓存，保留 72 小时。'}</p>
        </> : render.job.status === 'completed' ? <p>视频已清理或缓存已过期，请重新生成。</p> : null}
      </section> : null}
      {render.error || bridge.error ? <p role="alert" className="host-render-error">{render.error || bridge.error}</p> : null}
      <p>渲染使用提交时的已保存版本。此后在时间线上的修改不会影响进行中的任务。</p>
    </dialog>
  </>;
}
