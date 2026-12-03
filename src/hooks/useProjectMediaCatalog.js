import { useEffect, useState } from "react";
import { loadMediaContext, loadProjectMediaPage, PROJECT_MEDIA_PAGE_SIZE } from "../lib/projectMediaCatalog.js";

export function useProjectMediaCatalog(enabled) {
  const [context, setContext] = useState({ projectId: "", projects: [], locked: true });
  const [contextStatus, setContextStatus] = useState("loading");
  const [contextError, setContextError] = useState("");
  const [query, setQuery] = useState({ page: 1, keyword: "" });
  const [result, setResult] = useState({ key: "", assets: [], total: 0, status: "idle", error: "" });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setContextStatus("loading"); setContextError("");
    loadMediaContext(globalThis.location?.search || "", { signal: controller.signal }).then((value) => {
      if (controller.signal.aborted) return;
      setContext(value); setContextStatus("ready");
    }).catch((error) => {
      if (controller.signal.aborted) return;
      setContextStatus("error"); setContextError(error.message);
    });
    return () => controller.abort();
  }, [revision]);

  const key = `${context.projectId}:${query.page}:${query.keyword}:${revision}`;
  useEffect(() => {
    if (!enabled || contextStatus !== "ready" || !context.projectId) return undefined;
    const controller = new AbortController();
    setResult({ key, assets: [], total: 0, status: "loading", error: "" });
    const timer = setTimeout(() => {
      loadProjectMediaPage(context.projectId, { ...query, signal: controller.signal }).then((value) => {
        if (controller.signal.aborted) return;
        const lastPage = Math.max(1, Math.ceil(value.total / PROJECT_MEDIA_PAGE_SIZE));
        if (query.page > lastPage) { setQuery((previous) => ({ ...previous, page: lastPage })); return; }
        setResult({ key, ...value, status: "ready", error: "" });
      }).catch((error) => {
        if (!controller.signal.aborted) setResult({ key, assets: [], total: 0, status: "error", error: error.message });
      });
    }, query.keyword ? 250 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [context.projectId, contextStatus, enabled, key, query]);

  // Do not expose even one render of the previous project's assets after switching.
  const current = contextStatus === "ready" && result.key === key ? result : { assets: [], total: 0, status: context.projectId ? "loading" : "idle", error: "" };
  return {
    ...context, ...current, page: query.page, keyword: query.keyword, pageSize: PROJECT_MEDIA_PAGE_SIZE,
    status: contextStatus === "ready" ? current.status : contextStatus,
    error: contextError || current.error,
    selectProject: (projectId) => {
      if (context.locked || (projectId && !context.projects.some((project) => project.id === projectId))) return;
      setContext((value) => ({ ...value, projectId })); setQuery({ page: 1, keyword: "" });
      const url = new URL(globalThis.location.href);
      if (projectId) url.searchParams.set("project_id", projectId); else url.searchParams.delete("project_id");
      globalThis.history.replaceState(null, "", url);
    },
    setKeyword: (keyword) => setQuery({ page: 1, keyword }),
    setPage: (page) => setQuery((value) => ({ ...value, page })),
    refresh: () => setRevision((value) => value + 1),
  };
}
