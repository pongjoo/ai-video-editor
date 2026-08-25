const SESSION_ID_PATTERN = /^editor_[a-f0-9]{32}$/;

export class EditorSessionBridgeError extends Error {
  constructor(message, { status = 0, code = "EDITOR_BRIDGE_ERROR", details = {} } = {}) {
    super(message);
    this.name = "EditorSessionBridgeError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getEditorSessionId(search = globalThis.location?.search || "") {
  const value = new URLSearchParams(search).get("editor_session_id") || "";
  return SESSION_ID_PATTERN.test(value) ? value : "";
}

async function readError(response) {
  let payload;
  try {
    payload = await response.json();
  } catch {
    payload = {};
  }
  throw new EditorSessionBridgeError(payload.message || `请求失败（HTTP ${response.status}）`, {
    status: response.status,
    code: payload.code || "EDITOR_BRIDGE_HTTP_ERROR",
    details: payload.details && typeof payload.details === "object" ? payload.details : {},
  });
}

function assertSession(session, sessionId) {
  if (!session || session.id !== sessionId || !Number.isInteger(session.revision) || session.revision < 1) {
    throw new EditorSessionBridgeError("精编会话返回结构无效", { code: "EDITOR_SESSION_INVALID" });
  }
  return session;
}

function archiveUrlFor(session, sessionId) {
  const expected = `/api/editor-sessions/${encodeURIComponent(sessionId)}/archive`;
  if (session.archive_url !== expected) {
    throw new EditorSessionBridgeError("精编会话返回了不受信任的工程地址", {
      code: "EDITOR_ARCHIVE_URL_INVALID",
    });
  }
  return expected;
}

export async function loadEditorSessionArchive(sessionId, { fetchImpl = globalThis.fetch } = {}) {
  if (!SESSION_ID_PATTERN.test(sessionId)) {
    throw new EditorSessionBridgeError("精编会话 ID 无效", { code: "EDITOR_SESSION_ID_INVALID" });
  }
  const sessionResponse = await fetchImpl(`/api/editor-sessions/${encodeURIComponent(sessionId)}`, {
    credentials: "same-origin",
    cache: "no-store",
  });
  if (!sessionResponse.ok) await readError(sessionResponse);
  const session = assertSession(await sessionResponse.json(), sessionId);
  const archiveResponse = await fetchImpl(archiveUrlFor(session, sessionId), {
    credentials: "same-origin",
    cache: "no-store",
    headers: { Accept: "application/zip" },
  });
  if (!archiveResponse.ok) await readError(archiveResponse);
  const archive = await archiveResponse.blob();
  if (!archive.size) {
    throw new EditorSessionBridgeError("精编工程文件为空", { code: "EDITOR_ARCHIVE_EMPTY" });
  }
  return { session, archive };
}

export async function saveEditorSessionArchive(
  sessionId,
  revision,
  archive,
  { fetchImpl = globalThis.fetch } = {},
) {
  if (!SESSION_ID_PATTERN.test(sessionId)) {
    throw new EditorSessionBridgeError("精编会话 ID 无效", { code: "EDITOR_SESSION_ID_INVALID" });
  }
  if (!Number.isInteger(revision) || revision < 1) {
    throw new EditorSessionBridgeError("精编工程 revision 无效", { code: "EDITOR_REVISION_INVALID" });
  }
  if (!(archive instanceof Blob) || !archive.size) {
    throw new EditorSessionBridgeError("没有可保存的精编工程", { code: "EDITOR_ARCHIVE_EMPTY" });
  }
  const response = await fetchImpl(`/api/editor-sessions/${encodeURIComponent(sessionId)}/archive`, {
    method: "PUT",
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/zip",
      "If-Match": `"${revision}"`,
    },
    body: archive,
  });
  if (!response.ok) await readError(response);
  return assertSession(await response.json(), sessionId);
}
