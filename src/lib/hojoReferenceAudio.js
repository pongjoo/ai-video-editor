export const HOJO_REFERENCE_SAMPLE_RATE = 16000;

export function validateHojoReferenceSamples(samples, sampleRate = HOJO_REFERENCE_SAMPLE_RATE) {
  if (!(samples instanceof Float32Array) || samples.length < Math.ceil(sampleRate * 0.5)) {
    throw new Error("Hojo 原生克隆至少需要 0.5 秒参考声音");
  }
  for (const sample of samples) {
    if (!Number.isFinite(sample)) throw new Error("参考声音包含无效采样");
  }
  return samples;
}

function float32ToFloat16(value) {
  const floatView = new Float32Array(1);
  const intView = new Uint32Array(floatView.buffer);
  floatView[0] = value;
  const bits = intView[0];
  const sign = (bits >>> 16) & 0x8000;
  const exponent = ((bits >>> 23) & 0xff) - 127 + 15;
  const mantissa = bits & 0x7fffff;
  if (exponent <= 0) {
    if (exponent < -10) return sign;
    return sign | ((mantissa | 0x800000) >>> (14 - exponent));
  }
  if (exponent >= 31) return sign | (mantissa ? 0x7e00 : 0x7c00);
  return sign | (exponent << 10) | (mantissa >>> 13);
}

export function createHojoEncoderInput(samples, inputType = "float32", inputRank = 3) {
  if (!(samples instanceof Float32Array) || samples.length < 1) {
    throw new Error("参考声音没有可编码的采样");
  }
  for (const sample of samples) {
    if (!Number.isFinite(sample)) throw new Error("参考声音包含无效采样");
  }
  const dims = inputRank === 2 ? [1, samples.length] : [1, 1, samples.length];
  if (inputType === "float16") {
    return {
      type: "float16",
      data: Uint16Array.from(samples, float32ToFloat16),
      dims,
    };
  }
  return { type: "float32", data: samples, dims };
}

export function normalizeHojoReferenceCodes(values) {
  if (!values || typeof values.length !== "number" || values.length < 1) {
    throw new Error("Hojo 编码器没有返回有效语音 Token");
  }
  const codes = Int32Array.from(values, Number);
  for (let index = 0; index < values.length; index += 1) {
    const value = Number(values[index]);
    if (!Number.isSafeInteger(value) || value < 0 || codes[index] !== value) {
      throw new Error("Hojo 编码器返回了无效语音 Token");
    }
  }
  return codes;
}
