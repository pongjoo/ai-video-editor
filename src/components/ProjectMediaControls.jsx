export function ProjectMediaControls({ catalog, children }) {
  if (!catalog) return <div role="status" className="empty-state">正在连接项目素材…</div>;
  const { projectId, projects, locked, status, error, page, pageSize, total } = catalog;
  return <>
    <div className="project-media-controls">
      <label>当前项目
        <select aria-label="当前项目" value={projectId} disabled={locked || status === "loading" && !projects.length} onChange={(event) => catalog.selectProject(event.target.value)}>
          <option value="">请选择项目</option>
          {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
        </select>
      </label>
      <small>{locked ? "与当前精编会话绑定，不混入其他项目素材" : "选择项目后展示该项目素材；不会修改项目素材库"}</small>
      <div className="library-search">
        <input aria-label="搜索项目素材" placeholder="搜索项目素材名称" disabled={!projectId} value={catalog.keyword} onChange={(event) => catalog.setKeyword(event.target.value)} />
        <button type="button" onClick={catalog.refresh} aria-label="刷新项目素材">刷新</button>
      </div>
    </div>
    {error ? <div className="empty-state" role="alert">{error}<button type="button" onClick={catalog.refresh}>重试</button></div>
      : status === "loading" ? <div className="empty-state" role="status">正在读取项目素材…</div>
        : !projectId ? <div className="empty-state" role="status">请先选择项目，或从主系统的成品进入精细编辑。</div>
          : <>{children}<div className="project-media-pagination" aria-label="项目素材分页">
            <button type="button" disabled={page <= 1} onClick={() => catalog.setPage(page - 1)}>上一页</button>
            <span>第 {page} / {Math.max(1, Math.ceil(total / pageSize))} 页 · 共 {total} 条</span>
            <button type="button" disabled={page * pageSize >= total} onClick={() => catalog.setPage(page + 1)}>下一页</button>
          </div></>}
  </>;
}
