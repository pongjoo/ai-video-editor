import assert from "node:assert/strict";
import test from "node:test";

import {
  EditorSessionBridgeError,
  getEditorSessionId,
  loadEditorSessionArchive,
  saveEditorSessionArchive,
} from "./editorSessionBridge.js";

const SESSION_ID = "editor_0123456789abcdef0123456789abcdef";

test("reads only valid editor session ids from the query string", () => {
  assert.equal(getEditorSessionId(`?editor_session_id=${SESSION_ID}`), SESSION_ID);
  assert.equal(getEditorSessionId("?editor_session_id=../../bad"), "");
  assert.equal(getEditorSessionId(""), "");
});

test("loads session metadata and its portable archive", async () => {
  const calls = [];
  const archive = new Blob(["timeline"], { type: "application/zip" });
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url, options });
    if (url === `/api/editor-sessions/${SESSION_ID}`) {
      return new Response(JSON.stringify({
        id: SESSION_ID,
        status: "ready",
        revision: 3,
        archive_url: `/api/editor-sessions/${SESSION_ID}/archive`,
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response(archive, { status: 200, headers: { "Content-Type": "application/zip" } });
  };

  const loaded = await loadEditorSessionArchive(SESSION_ID, { fetchImpl });

  assert.equal(loaded.session.revision, 3);
  assert.equal(await loaded.archive.text(), "timeline");
  assert.deepEqual(calls.map((call) => call.url), [
    `/api/editor-sessions/${SESSION_ID}`,
    `/api/editor-sessions/${SESSION_ID}/archive`,
  ]);
});

test("saves with If-Match and returns the next revision", async () => {
  const archive = new Blob(["edited"], { type: "application/zip" });
  let request = null;
  const fetchImpl = async (url, options) => {
    request = { url, options };
    return new Response(JSON.stringify({ id: SESSION_ID, status: "editing", revision: 4 }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  const saved = await saveEditorSessionArchive(SESSION_ID, 3, archive, { fetchImpl });

  assert.equal(saved.revision, 4);
  assert.equal(request.url, `/api/editor-sessions/${SESSION_ID}/archive`);
  assert.equal(request.options.method, "PUT");
  assert.equal(request.options.headers["If-Match"], '"3"');
  assert.equal(request.options.body, archive);
});

test("surfaces structured revision conflicts", async () => {
  const fetchImpl = async () => new Response(JSON.stringify({
    code: "EDITOR_REVISION_CONFLICT",
    message: "工程已被其他窗口保存",
    details: { current_revision: 4 },
  }), { status: 409, headers: { "Content-Type": "application/json" } });

  await assert.rejects(
    saveEditorSessionArchive(SESSION_ID, 3, new Blob(["edited"]), { fetchImpl }),
    (error) => {
      assert.ok(error instanceof EditorSessionBridgeError);
      assert.equal(error.status, 409);
      assert.equal(error.code, "EDITOR_REVISION_CONFLICT");
      assert.equal(error.details.current_revision, 4);
      return true;
    },
  );
});
