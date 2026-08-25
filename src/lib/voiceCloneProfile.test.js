import assert from "node:assert/strict";
import test from "node:test";

import { createVoiceCloneProfile } from "./voiceCloneProfile.js";
import { HOJO_NATIVE_CLONE_ENGINE, HOJO_REFERENCE_VERSION } from "./voiceGenerationPlan.js";

const draft = { name: "reference.wav", sourceKind: "upload", blob: new Blob(["voice"]) };
const testBlob = new Blob(["test"]);

test("stores a native Hojo profile with transcript and codec tokens", () => {
  const profile = createVoiceCloneProfile({
    id: "native-1", draft, testBlob, mode: HOJO_NATIVE_CLONE_ENGINE,
    referenceText: "这是参考声音的原文。", referenceCodes: Int32Array.from([7, 8, 9]), now: "2026-08-25T00:00:00.000Z",
  });
  assert.equal(profile.cloneEngine, HOJO_NATIVE_CLONE_ENGINE);
  assert.equal(profile.hojoReferenceVersion, HOJO_REFERENCE_VERSION);
  assert.equal(profile.referenceText, "这是参考声音的原文。");
  assert.deepEqual([...profile.referenceCodes], [7, 8, 9]);
  assert.equal(profile.embedding, undefined);
});

test("keeps OpenVoice embeddings in legacy-compatible profiles", () => {
  const profile = createVoiceCloneProfile({
    id: "openvoice-1", draft, testBlob, mode: "openvoice", embedding: Float32Array.from([0.1, 0.2]), now: "2026-08-25T00:00:00.000Z",
  });
  assert.equal(profile.cloneEngine, "openvoice");
  assert.equal(profile.embeddingVersion, 2);
  assert.ok(Math.abs(profile.embedding[0] - 0.1) < 1e-6);
  assert.ok(Math.abs(profile.embedding[1] - 0.2) < 1e-6);
  assert.equal(profile.referenceCodes, undefined);
});

test("rejects a native profile without an exact reference transcript", () => {
  assert.throws(
    () => createVoiceCloneProfile({ id: "bad", draft, testBlob, mode: HOJO_NATIVE_CLONE_ENGINE, referenceCodes: [1] }),
    /参考音频对应原文/,
  );
});
