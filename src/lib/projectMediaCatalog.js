import { getEditorSessionId } from "./editorSessionBridge.js";

export const PROJECT_MEDIA_PAGE_SIZE = 24;
const projectIdValid = (id) => /^proj_[A-Za-z0-9_-]+$/.test(id || "");
export const shouldLoadOnlineMedia = (tab) => tab === "library";

async function readJson(url, { fetchImpl = globalThis.fetch, signal } = {}) {
  signal?.throwIfAborted();
  const response = await fetchImpl(url, { signal, credentials: "same-origin", cache: "no-store" });
  const body = await response.json();
  signal?.throwIfAborted();
  if (!response.ok) throw new Error(body?.message || `素材请求失败（HTTP ${response.status}）`);
  return body;
}

export async function loadMediaContext(search = "", options = {}) {
  const params = new URLSearchParams(search);
  if (params.has("editor_session_id")) {
    const sessionId = getEditorSessionId(search);
    if (!sessionId) throw new Error("精编会话无效，请从项目重新进入");
    const session = await readJson(`/api/editor-sessions/${encodeURIComponent(sessionId)}`, options);
    if (!projectIdValid(session.project_id)) throw new Error("精编会话缺少有效项目归属");
    const project = await readJson(`/api/projects/${encodeURIComponent(session.project_id)}`, options);
    if (project.id !== session.project_id) throw new Error("项目归属不一致");
    return { projectId: project.id, projects: [project], locked: true };
  }
  const projects = [];
  for (let page = 1; ; page += 1) {
    const payload = await readJson(`/api/projects?page=${page}&page_size=100`, options);
    if (!Array.isArray(payload.items) || !Number.isInteger(payload.total)) throw new Error("项目列表返回结构无效");
    projects.push(...payload.items);
    if (projects.length >= payload.total) break;
    if (!payload.items.length) throw new Error("项目列表分页不完整，请刷新重试");
  }
  const requested = params.get("project_id") || "";
  if (requested && !projects.some((project) => project.id === requested)) throw new Error("所选项目不存在，请从主系统重新进入");
  return { projectId: requested, projects, locked: false };
}

export async function loadProjectMediaPage(projectId, {
  page = 1, keyword = "", origin = globalThis.location?.origin || "http://localhost", ...options
} = {}) {
  if (!projectIdValid(projectId)) throw new Error("请先选择项目");
  const params = new URLSearchParams({ scope_type: "project", project_id: projectId, page: String(page), page_size: String(PROJECT_MEDIA_PAGE_SIZE), keyword });
  const payload = await readJson(`/api/assets?${params}`, options);
  if (!Array.isArray(payload.items) || !Number.isInteger(payload.total)) throw new Error("项目素材返回结构无效");
  const assets = payload.items.map((item) => {
    if (!item.project_ids?.includes(projectId) || item.scope_type !== "project") throw new Error("素材项目归属不一致，已阻止显示");
    if (!/^[A-Za-z0-9_-]+$/.test(item.id)) throw new Error("素材标识无效");
    const folders = (item.composition_folders || []).filter((folder) => folder.project_id === projectId).map((folder) => folder.folder_name);
    const unavailable = item.availability !== "online";
    return {
      id: `project-${item.id}`, hostAssetId: item.id, projectId, type: item.media_type === "image" ? "image" : "video",
      src: unavailable ? "" : new URL(`/api/assets/${item.id}/media`, origin).href,
      thumbnail: item.thumbnail_url ? new URL(`/api/assets/${item.id}/thumbnail`, origin).href : "",
      name: item.original_name, width: item.width, height: item.height, duration: item.duration_sec,
      trackFrames: [], provider: "当前项目素材", unavailable,
      meta: unavailable ? "源文件不可用，请在主系统修复" : [folders.join(" / "), item.color_label || (item.color_tag ? `颜色 ${item.color_tag}` : ""), `${Number(item.duration_sec || 0).toFixed(1)} 秒`].filter(Boolean).join(" · "),
    };
  });
  return { assets, total: payload.total };
}
