export const HOJO_NATIVE_CLONE_ENGINE = "hojo-native";
export const HOJO_REFERENCE_VERSION = 1;

function nativeReferenceFromProfile(profile) {
  if (profile?.cloneEngine !== HOJO_NATIVE_CLONE_ENGINE) return null;
  const text = String(profile.referenceText || "").trim();
  const rawCodes = profile.referenceCodes;
  if (!text || !rawCodes || typeof rawCodes.length !== "number" || rawCodes.length < 1) return null;
  const codes = Int32Array.from(rawCodes, Number);
  if ([...codes].some((code) => !Number.isInteger(code) || code < 0)) return null;
  return { text, codes };
}

export function resolveVoiceGenerationPlan(voice, profile) {
  const nativeReference = nativeReferenceFromProfile(profile);
  if (nativeReference) {
    return {
      voice: { ...voice, engine: "hojo" },
      nativeReference,
      openVoiceEmbedding: null,
    };
  }
  return {
    voice,
    nativeReference: null,
    openVoiceEmbedding: profile?.embedding || null,
  };
}
