import assert from "node:assert/strict";
import test from "node:test";

import {
  HOJO_NATIVE_CLONE_ENGINE,
  HOJO_REFERENCE_VERSION,
  resolveVoiceGenerationPlan,
} from "./voiceGenerationPlan.js";

const chineseVoice = {
  id: "zh_f_qinglan",
  name: "晴岚",
  language: "中文",
  engine: "hojo",
};

test("uses Hojo reference codes directly for a native clone profile", () => {
  const plan = resolveVoiceGenerationPlan(chineseVoice, {
    cloneEngine: HOJO_NATIVE_CLONE_ENGINE,
    hojoReferenceVersion: HOJO_REFERENCE_VERSION,
    referenceText: "这是参考声音。",
    referenceCodes: Int32Array.from([12, 34, 56]),
  });

  assert.equal(plan.voice.engine, "hojo");
  assert.equal(plan.openVoiceEmbedding, null);
  assert.equal(plan.nativeReference.text, "这是参考声音。");
  assert.deepEqual([...plan.nativeReference.codes], [12, 34, 56]);
});

test("keeps legacy OpenVoice profiles on the conversion path", () => {
  const embedding = Float32Array.from([0.1, 0.2]);
  const plan = resolveVoiceGenerationPlan(chineseVoice, { embedding });

  assert.equal(plan.voice, chineseVoice);
  assert.equal(plan.nativeReference, null);
  assert.equal(plan.openVoiceEmbedding, embedding);
});

test("does not activate an incomplete native clone profile", () => {
  const plan = resolveVoiceGenerationPlan(chineseVoice, {
    cloneEngine: HOJO_NATIVE_CLONE_ENGINE,
    referenceText: "",
    referenceCodes: Int32Array.from([]),
  });

  assert.equal(plan.nativeReference, null);
  assert.equal(plan.openVoiceEmbedding, null);
});

test("routes an English selection through Hojo when a native profile is active", () => {
  const plan = resolveVoiceGenerationPlan({
    id: "af_heart",
    name: "Heart",
    language: "English",
    engine: "kokoro",
  }, {
    cloneEngine: HOJO_NATIVE_CLONE_ENGINE,
    hojoReferenceVersion: HOJO_REFERENCE_VERSION,
    referenceText: "This is the reference voice.",
    referenceCodes: [7, 8, 9],
  });

  assert.equal(plan.voice.engine, "hojo");
  assert.equal(plan.voice.language, "English");
  assert.deepEqual([...plan.nativeReference.codes], [7, 8, 9]);
});
