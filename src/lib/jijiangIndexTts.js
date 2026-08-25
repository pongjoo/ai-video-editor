const INDEX_PROVIDER = "local-indextts";
const AUDIO_URL_PATTERN = /^\/api\/tts-audios\/[A-Za-z0-9_-]+\/media$/;

async function responseMessage(response, fallback) {
  try {
    const payload = await response.json();
    return String(payload?.message || payload?.detail || fallback);
  } catch {
    return fallback;
  }
}

export async function fetchJijiangIndexVoices({ fetchImpl = globalThis.fetch } = {}) {
  const response = await fetchImpl("/api/voices?enabled_only=true", {
    credentials: "same-origin",
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(await responseMessage(response, "无法读取主项目 IndexTTS 音色"));
  }
  const payload = await response.json();
  if (!Array.isArray(payload?.items)) throw new Error("IndexTTS 音色列表结构无效");

  return payload.items
    .filter((voice) => voice?.provider === INDEX_PROVIDER && voice?.enabled !== false)
    .filter((voice) => typeof voice.id === "string" && typeof voice.name === "string")
    .map((voice) => ({
      id: voice.id,
      name: voice.name,
      language: "中文",
      detail: "巨匠主项目 · IndexTTS2 音色",
      gender: "IndexTTS2",
      engine: "jijiang-indextts",
      defaultSpeed: Number.isFinite(Number(voice.default_speed)) ? Number(voice.default_speed) : 1,
      sampleUrl: typeof voice.sample_audio_url === "string" && voice.sample_audio_url.startsWith("/api/")
        ? voice.sample_audio_url
        : "",
      avatarUrl: "",
    }));
}

export async function synthesizeJijiangIndexVoice({
  text,
  voiceId,
  speed = 1,
  fetchImpl = globalThis.fetch,
}) {
  const response = await fetchImpl("/api/tts/preview", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text: String(text || "").trim(),
      voice_id: voiceId,
      speed,
      provider_params: {},
    }),
  });
  if (!response.ok) {
    throw new Error(await responseMessage(response, "IndexTTS2 配音生成失败"));
  }
  const payload = await response.json();
  if (
    payload?.provider !== INDEX_PROVIDER
    || typeof payload.audio_url !== "string"
    || !AUDIO_URL_PATTERN.test(payload.audio_url)
  ) {
    throw new Error("IndexTTS2 返回结果结构无效");
  }

  const audioResponse = await fetchImpl(payload.audio_url, {
    credentials: "same-origin",
    cache: "no-store",
    headers: { Accept: "audio/*" },
  });
  if (!audioResponse.ok) {
    throw new Error(await responseMessage(audioResponse, "无法读取 IndexTTS2 生成音频"));
  }
  const blob = await audioResponse.blob();
  if (!blob.size) throw new Error("IndexTTS2 生成音频为空");
  return {
    blob,
    duration: Math.max(0, Number(payload.duration_sec) || 0),
    provider: payload.provider,
    model: String(payload.model || "local-indextts"),
  };
}
