import assert from "node:assert/strict";
import test from "node:test";

import {
  createHojoEncoderInput,
  normalizeHojoReferenceCodes,
  validateHojoReferenceSamples,
} from "./hojoReferenceAudio.js";

test("accepts a finite reference clip that is at least half a second", () => {
  const samples = Float32Array.from({ length: 8000 }, (_, index) => Math.sin(index / 12) * 0.1);
  assert.equal(validateHojoReferenceSamples(samples, 16000), samples);
});

test("rejects reference clips that are too short", () => {
  assert.throws(
    () => validateHojoReferenceSamples(new Float32Array(2000), 16000),
    /至少需要 0.5 秒/,
  );
});

test("creates float32 and float16 encoder tensors from the same samples", () => {
  const samples = Float32Array.from([0, 1, -1, 0.5]);
  const float32 = createHojoEncoderInput(samples, "float32");
  const float16 = createHojoEncoderInput(samples, "float16");

  assert.equal(float32.type, "float32");
  assert.equal(float32.data, samples);
  assert.deepEqual(float32.dims, [1, 1, 4]);
  assert.equal(float16.type, "float16");
  assert.deepEqual([...float16.data], [0x0000, 0x3c00, 0xbc00, 0x3800]);
  assert.deepEqual(createHojoEncoderInput(samples, "float32", 2).dims, [1, 4]);
});

test("normalizes integer encoder output for IndexedDB storage", () => {
  assert.deepEqual(
    [...normalizeHojoReferenceCodes(BigInt64Array.from([12n, 34n, 56n]))],
    [12, 34, 56],
  );
});
