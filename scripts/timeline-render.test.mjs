import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { strToU8, zipSync } from "fflate";

const cli = fileURLToPath(new URL("./timeline-command.mjs", import.meta.url));
function execute(program, args, encoding = "utf8") {
  const result = spawnSync(program, args, { encoding, timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
  assert.equal(result.status, 0, result.error?.message || String(result.stderr));
  return result.stdout;
}
function rms(buffer, start, end) {
  const begin = Math.round(start * 48000);
  const finish = Math.min(Math.round(end * 48000), buffer.length / 4);
  let sum = 0;
  for (let i = begin; i < finish; i++) sum += buffer.readFloatLE(i * 4) ** 2;
  return Math.sqrt(sum / (finish - begin));
}

test("CLI renders trimmed/speed/hold clips and looped audio, verifies before publication and protects history", () => {
  const directory = mkdtempSync(join(tmpdir(), "timeline-cli-render-test-"));
  try {
    const source = join(directory, "source.mp4");
    const tone = join(directory, "tone.wav");
    execute("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=red:s=64x32:r=24:d=1", "-f", "lavfi", "-i", "color=blue:s=64x32:r=24:d=1", "-filter_complex", "[0:v][1:v]concat=n=2:v=1:a=0", "-c:v", "libx264", source]);
    execute("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=0.1", tone]);
    const payload = {
      format: "timeline-studio-archive",
      project: {
        fitMode: "contain", musicVolume: 1,
        visualSegments: [
          { id: "a", type: "video", duration: 0.5, sourceStart: 1, sourceDuration: 1, sourceMediaDuration: 2, playbackRate: 2 },
          { id: "b", type: "video", duration: 1, sourceStart: 0, sourceDuration: 0.25, sourceFillMode: "hold-last-frame" },
        ],
        musicSegments: [{ id: "music", start: 0.25, duration: 1.25, sourceDuration: 0.1, sourceFillMode: "loop", fadeIn: 0.2, fadeOut: 0.25 }],
      },
      media: { visuals: [{ id: "a", path: "media/source.mp4" }, { id: "b", path: "media/source.mp4" }], music: { path: "media/tone.wav" } },
    };
    const archive = join(directory, "project.timeline");
    const request = join(directory, "render.json");
    const output = join(directory, "final.mp4");
    const saveArchive = () => writeFileSync(archive, zipSync({ "project.json": strToU8(JSON.stringify(payload)), "media/source.mp4": readFileSync(source), "media/tone.wav": readFileSync(tone) }));
    const saveRequest = video => writeFileSync(request, JSON.stringify({ schemaVersion: 1, project: archive, output: { video }, render: { width: 64, height: 64, frameRate: 24 } }));
    saveArchive(); saveRequest(output);
    const result = JSON.parse(execute(process.execPath, [cli, "project.render", request]));
    assert.equal(result.ok, true);
    assert.equal(result.verification.frameCount, 36);
    assert.equal(result.verification.hasAudio, true);
    assert.ok(Math.abs(result.verification.duration - 1.5) < 0.05);
    for (const [time, channel] of [[0.2, 2], [1.4, 0]]) {
      const frame = execute("ffmpeg", ["-v", "error", "-ss", String(time), "-i", output, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"], null);
      assert.ok(frame[(32 * 64 + 32) * 3 + channel] > 200, "trim/constant speed and held last frame must select the expected source color");
      assert.ok(frame[0] < 10 && frame[1] < 10 && frame[2] < 10, "contain keeps black letterboxing");
    }
    const pcm = execute("ffmpeg", ["-v", "error", "-i", output, "-vn", "-ar", "48000", "-ac", "1", "-f", "f32le", "pipe:1"], null);
    assert.ok(rms(pcm, 0.03, 0.18) < 0.001, "audio start offset is preserved");
    assert.ok(rms(pcm, 0.6, 0.8) > 0.03, "short source audio must loop rather than end after 0.1s");
    assert.ok(rms(pcm, 1.46, 1.49) < rms(pcm, 0.6, 0.8) * 0.3, "fade out must reach the final audio");
    const before = readFileSync(output);
    const repeated = spawnSync(process.execPath, [cli, "project.render", request], { encoding: "utf8", timeout: 30000, cwd: dirname(cli) });
    assert.notEqual(repeated.status, 0);
    assert.equal(JSON.parse(repeated.stdout).code, "OUTPUT_EXISTS");
    assert.deepEqual(readFileSync(output), before);
    payload.project.musicVolume = 0;
    const muted = join(directory, "muted.mp4");
    saveArchive(); saveRequest(muted);
    execute(process.execPath, [cli, "project.render", request]);
    const silentPcm = execute("ffmpeg", ["-v", "error", "-i", muted, "-vn", "-ar", "48000", "-ac", "1", "-f", "f32le", "pipe:1"], null);
    assert.ok(rms(silentPcm, 0.1, 1.4) < 0.0001, "music volume zero must remain silent");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
