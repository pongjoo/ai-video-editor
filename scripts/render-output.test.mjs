import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { publishRenderOutput } from "./render-output.mjs";

const plan = { width: 64, height: 64, duration: 2, frameRate: 24, hasAudio: true };
const valid = () => ({ format: { duration: "2" }, streams: [
  { codec_type: "video", width: 64, height: 64, duration: "2", nb_read_frames: "48" },
  { codec_type: "audio", duration: "2" },
] });

test("publishes only validated output and never replaces an existing file", async () => {
  const directory = await mkdtemp(join(tmpdir(), "timeline-publish-test-"));
  const temporary = join(directory, "temporary.mp4");
  const output = join(directory, "final.mp4");
  try {
    await writeFile(temporary, "new-render");
    for (const mutate of [
      probe => { probe.streams[0].width = 32; },
      probe => { probe.streams[0].nb_read_frames = "1"; },
      probe => { probe.streams[0].duration = "0.1"; },
      probe => { probe.streams.pop(); },
      probe => { probe.format.duration = "NaN"; },
    ]) {
      const probe = valid(); mutate(probe);
      await assert.rejects(publishRenderOutput({ temporary, output, plan, probe }), { code: "RENDER_VERIFICATION_FAILED" });
      await assert.rejects(readFile(output), { code: "ENOENT" });
    }
    await publishRenderOutput({ temporary, output, plan, probe: valid() });
    assert.equal(await readFile(output, "utf8"), "new-render");
    const replacement = join(directory, "replacement.mp4");
    await writeFile(replacement, "replacement");
    await assert.rejects(publishRenderOutput({ temporary: replacement, output, plan, probe: valid() }), { code: "OUTPUT_EXISTS" });
    assert.equal(await readFile(output, "utf8"), "new-render");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
