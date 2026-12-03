import test from "node:test";
import assert from "node:assert/strict";
import { loadMediaContext, loadProjectMediaPage, shouldLoadOnlineMedia } from "./projectMediaCatalog.js";

const response = (body) => ({ ok: true, json: async () => body });
test("online sources require explicit online tab", () => {
  for (const tab of [undefined, "project", "mine", "upload"]) assert.equal(shouldLoadOnlineMedia(tab), false);
  assert.equal(shouldLoadOnlineMedia("library"), true);
});
test("session project overrides URL project and stays locked", async () => {
  const calls = [];
  const result = await loadMediaContext("?editor_session_id=editor_" + "a".repeat(32) + "&project_id=proj_other", {
    fetchImpl: async (url) => { calls.push(url); return response(url.includes("editor-sessions") ? { project_id: "proj_session" } : { id: "proj_session", name: "款 A" }); },
  });
  assert.equal(result.projectId, "proj_session"); assert.equal(result.locked, true);
  assert.equal(calls.length, 2);
});
test("invalid session does not fall back to unrelated standalone project", async () => {
  await assert.rejects(loadMediaContext("?editor_session_id=invalid&project_id=proj_other", { fetchImpl: () => assert.fail("must not fetch") }), /会话无效/);
});
test("server failures retain useful message and do not become an empty successful catalog", async () => {
  await assert.rejects(loadProjectMediaPage("proj_a", { fetchImpl: async () => ({ ok: false, status: 500, json: async () => ({ message: "素材数据库读取失败" }) }) }), /素材数据库读取失败/);
});
test("standalone lists all project pages but never selects one implicitly", async () => {
  const pages = [];
  const result = await loadMediaContext("", { fetchImpl: async (url) => {
    const page = new URL(url, "http://local").searchParams.get("page"); pages.push(page);
    return response({ items: page === "1" ? Array.from({ length: 100 }, (_, i) => ({ id: `proj_${i}`, name: `${i}` })) : [{ id: "proj_last", name: "最后" }], total: 101 });
  } });
  assert.deepEqual(pages, ["1", "2"]); assert.equal(result.projects.length, 101); assert.equal(result.projectId, "");
});
test("asset request scopes and paginates; refuses mismatched project data", async () => {
  let requested;
  const options = { origin: "http://editor", fetchImpl: async (url) => {
    requested = new URL(url, "http://editor");
    return response({ total: 48, items: [{ id: "asset_a", project_ids: ["proj_a"], scope_type: "project", original_name: "鞋.mp4", media_type: "video", availability: "online", duration_sec: 2.5, width: 640, height: 360 }] });
  } };
  const page = await loadProjectMediaPage("proj_a", { ...options, page: 2, keyword: "鞋" });
  assert.equal(requested.searchParams.get("project_id"), "proj_a"); assert.equal(requested.searchParams.get("page"), "2");
  assert.equal(requested.searchParams.get("scope_type"), "project");
  assert.equal(page.assets[0].src, "http://editor/api/assets/asset_a/media"); assert.equal(page.total, 48);
  await assert.rejects(loadProjectMediaPage("proj_b", options), /归属/);
});
test("no project cannot issue an unscoped media request", async () => {
  await assert.rejects(loadProjectMediaPage("", { fetchImpl: () => assert.fail("must not fetch") }), /选择项目/);
});
test("aborted older result cannot be returned even when transport ignores abort", async () => {
  const controller = new AbortController();
  await assert.rejects(loadProjectMediaPage("proj_a", { signal: controller.signal, fetchImpl: async () => {
    controller.abort(); return response({ items: [], total: 0 });
  } }), { name: "AbortError" });
});
test("missing source remains visible but cannot be used", async () => {
  const data = await loadProjectMediaPage("proj_a", { fetchImpl: async () => response({ total: 1, items: [{ id: "asset_a", scope_type: "project", project_ids: ["proj_a"], availability: "missing", original_name: "missing.mp4" }] }) });
  assert.equal(data.assets[0].unavailable, true);
  assert.equal(data.assets[0].src, "");
});
