import assert from "node:assert/strict";
import test from "node:test";

import {
  fetchJijiangIndexVoices,
  synthesizeJijiangIndexVoice,
} from "./jijiangIndexTts.js";

test("maps enabled host IndexTTS voices into editor voices", async () => {
  const fetchImpl = async (url) => {
    assert.equal(url, "/api/voices?enabled_only=true");
    return new Response(JSON.stringify({
      items: [
        {
          id: "voice_index",
          name: "主项目克隆音色",
          provider: "local-indextts",
          default_speed: 1.05,
          sample_audio_url: "/api/voices/sample-audio?path=reference.wav",
          enabled: true,
        },
        { id: "voice_other", name: "其他引擎", provider: "piper", enabled: true },
      ],
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  const voices = await fetchJijiangIndexVoices({ fetchImpl });

  assert.equal(voices.length, 1);
  assert.deepEqual(voices[0], {
    id: "voice_index",
    name: "主项目克隆音色",
    language: "中文",
    detail: "巨匠主项目 · IndexTTS2 音色",
    gender: "IndexTTS2",
    engine: "jijiang-indextts",
    defaultSpeed: 1.05,
    sampleUrl: "/api/voices/sample-audio?path=reference.wav",
    avatarUrl: "",
  });
});

test("synthesizes with the host TTS preview endpoint and returns its audio blob", async () => {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url, options });
    if (url === "/api/tts/preview") {
      return new Response(JSON.stringify({
        id: "ttsaudio_preview",
        provider: "local-indextts",
        model: "local-indextts",
        duration_sec: 2.4,
        audio_url: "/api/tts-audios/ttsaudio_preview/media",
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response(new Blob(["index-audio"], { type: "audio/wav" }), {
      status: 200,
      headers: { "Content-Type": "audio/wav" },
    });
  };

  const result = await synthesizeJijiangIndexVoice({
    text: "测试文案",
    voiceId: "voice_index",
    speed: 1.1,
    fetchImpl,
  });

  assert.equal(await result.blob.text(), "index-audio");
  assert.equal(result.duration, 2.4);
  assert.equal(result.provider, "local-indextts");
  assert.deepEqual(JSON.parse(calls[0].options.body), {
    text: "测试文案",
    voice_id: "voice_index",
    speed: 1.1,
    provider_params: {},
  });
  assert.deepEqual(calls.map((call) => call.url), [
    "/api/tts/preview",
    "/api/tts-audios/ttsaudio_preview/media",
  ]);
});

test("rejects malformed host voice responses", async () => {
  const fetchImpl = async () => new Response(JSON.stringify({ items: "bad" }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });

  await assert.rejects(
    fetchJijiangIndexVoices({ fetchImpl }),
    /IndexTTS 音色列表结构无效/,
  );
});
