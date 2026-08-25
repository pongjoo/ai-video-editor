import { OPENVOICE_EMBEDDING_VERSION } from "./openVoiceRuntime.js";
import { HOJO_NATIVE_CLONE_ENGINE, HOJO_REFERENCE_VERSION } from "./voiceGenerationPlan.js";

export function createVoiceCloneProfile({
  id = crypto.randomUUID(),
  draft,
  testBlob,
  mode,
  embedding,
  referenceText,
  referenceCodes,
  now = new Date().toISOString(),
}) {
  if (!draft?.blob || !testBlob) throw new Error("请先完成克隆试听");
  const common = {
    id,
    name: draft.name.replace(/\.[^.]+$/, "") || "我的克隆声音",
    sourceKind: draft.sourceKind,
    referenceBlob: draft.blob,
    testBlob,
    cloneEngine: mode,
    favorite: false,
    authorized: true,
    createdAt: now,
    updatedAt: now,
  };
  if (mode === HOJO_NATIVE_CLONE_ENGINE) {
    const text = String(referenceText || "").trim();
    if (!text) throw new Error("请填写参考音频对应原文");
    if (!referenceCodes?.length) throw new Error("请先提取 Hojo 原生音色");
    return {
      ...common,
      hojoReferenceVersion: HOJO_REFERENCE_VERSION,
      referenceText: text,
      referenceCodes: Int32Array.from(referenceCodes),
    };
  }
  if (!embedding?.length) throw new Error("请先提取 OpenVoice 音色");
  return {
    ...common,
    cloneEngine: "openvoice",
    embedding: Float32Array.from(embedding),
    embeddingVersion: OPENVOICE_EMBEDDING_VERSION,
  };
}
