import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { buildFfmpegRenderPlan } from "./projectRenderPlan.js";

function fixture(overrides = {}) {
  return {
    project: { visualSegments: [{ id: "a", type: "video", duration: 1, sourceStart: 0, sourceDuration: 1, playbackRate: 1 }], ...overrides },
    media: { visuals: [{ id: "a", path: "a.mp4" }, { id: "b", path: "b.mp4" }], music: { path: "music.wav" } },
    extractedFiles: new Map([["a.mp4", "/fixture/a.mp4"], ["b.mp4", "/fixture/b.mp4"], ["music.wav", "/fixture/music.wav"]]),
    settings: { width: 64, height: 64, frameRate: 24 },
  };
}
function graph(plan) { return plan.args[plan.args.indexOf("-filter_complex") + 1]; }

test("fractional clip durations allocate frames by cumulative timeline boundaries", () => {
  const data = fixture();
  data.settings.frameRate = 30;
  data.project.visualSegments = [1.683, 2.483, 6.783, 2.9].map(duration => ({
    id: "a", type: "video", duration, sourceDuration: duration,
  }));
  const plan = buildFfmpegRenderPlan(data);
  // 50 + 75 + 203 + 87 = 415, not four independently rounded spans.
  for (const frames of [50, 75, 203, 87]) assert.match(graph(plan), new RegExp(`trim=end_frame=${frames}\\b`));
  assert.ok(Math.abs(plan.duration - 13.849) < 1e-9);
});

test("cover crops to fill and contain preserves the complete source", () => {
  assert.match(graph(buildFfmpegRenderPlan(fixture({ fitMode: "cover" }))), /force_original_aspect_ratio=increase.*crop=64:64/);
  assert.match(graph(buildFfmpegRenderPlan(fixture({ fitMode: "contain" }))), /force_original_aspect_ratio=decrease.*pad=64:64/);
});

test("invalid numeric settings and contradictory source spans fail before FFmpeg", () => {
  for (const settings of [{ frameRate: NaN }, { width: Infinity }, { crf: 60 }]) {
    assert.throws(() => buildFfmpegRenderPlan({ ...fixture(), settings }), { code: "INVALID_RENDER_SETTINGS" });
  }
  const data = fixture();
  data.project.visualSegments[0].sourceDuration = 2;
  assert.throws(() => buildFfmpegRenderPlan(data), { code: "INVALID_SOURCE_RANGE" });
  data.project.visualSegments[0].sourceDuration = 1;
  data.project.visualSegments[0].sourceStart = -1;
  assert.throws(() => buildFfmpegRenderPlan(data), { code: "INVALID_SOURCE_RANGE" });
  data.project.visualSegments[0].sourceStart = 0;
  data.project.visualSegments[0].sourceMediaDuration = NaN;
  assert.throws(() => buildFfmpegRenderPlan(data), { code: "INVALID_SOURCE_RANGE" });
});

test("unsupported visible settings are not silently dropped", () => {
  for (const extra of [{ keyframes: [{time:0,x:10}] }, { speedCurve: { enabled: true } }, { smartFrame: { enabled: true } }]) {
    const data = fixture();
    Object.assign(data.project.visualSegments[0], extra);
    assert.throws(() => buildFfmpegRenderPlan(data), error => error.code === "UNSUPPORTED_RENDER_FEATURE" && error.message.includes("a"));
  }
  assert.throws(() => buildFfmpegRenderPlan(fixture({ selectedFilterId: "warm" })), { code: "UNSUPPORTED_RENDER_FEATURE" });
});

test("disabled captions do not block rendering", () => {
  assert.doesNotThrow(() => buildFfmpegRenderPlan(fixture({ captionsEnabled: false, captionSegments: [{ text: "hidden" }] })));
});

test("short-source hold uses the frozen source range and preserves output duration", () => {
  const data = fixture();
  Object.assign(data.project.visualSegments[0], { duration: 2, sourceDuration: 0.25, playbackRate: 0.25, sourceFillMode: "hold-last-frame" });
  const plan = buildFfmpegRenderPlan(data);
  assert.match(graph(plan), /trim=start=0:duration=0.25/);
  assert.match(graph(plan), /tpad=stop_mode=clone/);
  assert.equal(plan.duration, 2);
});

test("music mute, source looping and fades survive render planning", () => {
  const plan = buildFfmpegRenderPlan(fixture({ musicVolume: 0, musicSegments: [
    { id: "music", start: 0, duration: 1, sourceStart: 0.2, sourceDuration: 0.1, playbackRate: 1, sourceFillMode: "loop", fadeIn: 0.1, fadeOut: 0.2 },
  ] }));
  assert.match(graph(plan), /volume=0[,\[]/);
  assert.match(graph(plan), /aloop=/);
  assert.match(graph(plan), /afade=t=in/);
  assert.match(graph(plan), /afade=t=out/);
});

test("fade keeps total timeline length and rejects unsupported transitions", () => {
  const data = fixture();
  data.project.visualSegments.push({ ...data.project.visualSegments[0], id: "b" });
  data.project.visualSegments[0].transition = { id: "fade", duration: 0.4 };
  const plan = buildFfmpegRenderPlan(data);
  assert.equal(plan.duration, 2);
  assert.match(graph(plan), /xfade=transition=fade:duration=0.4:offset=0.6/);
  data.project.visualSegments[0].transition.id = "glitch";
  assert.throws(() => buildFfmpegRenderPlan(data), { code: "UNSUPPORTED_RENDER_FEATURE" });
});

test("real FFmpeg export keeps frame count and visibly blends the transition", () => {
  const directory = mkdtempSync(join(tmpdir(), "jijiang-render-plan-"));
  const run = (program, args, encoding = "utf8") => {
    const result = spawnSync(program, args, { encoding, timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
    assert.equal(result.status, 0, result.error?.message || String(result.stderr));
    return result.stdout;
  };
  try {
    const data = fixture({ fitMode: "cover" });
    for (const [id, color] of [["a", "red"], ["b", "blue"]]) {
      const path = join(directory, `${id}.mp4`);
      run("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", `color=c=${color}:s=64x32:r=24:d=1`, "-c:v", "libx264", "-pix_fmt", "yuv420p", path]);
      data.extractedFiles.set(`${id}.mp4`, path);
    }
    data.project.visualSegments.push({ ...data.project.visualSegments[0], id: "b" });
    data.project.visualSegments[0].transition = { id: "fade", duration: 0.5 };
    const plan = buildFfmpegRenderPlan(data);
    const target = join(directory, "result.mp4");
    run("ffmpeg", [...plan.args, target]);
    const probe = JSON.parse(run("ffprobe", ["-v", "error", "-count_frames", "-show_entries", "stream=width,height,nb_read_frames:format=duration", "-of", "json", target]));
    assert.equal(probe.streams[0].width, 64);
    assert.equal(probe.streams[0].height, 64);
    assert.equal(Number(probe.streams[0].nb_read_frames), 48);
    assert.ok(Math.abs(Number(probe.format.duration) - 2) < 1 / 24);
    const frame = run("ffmpeg", ["-v", "error", "-ss", "0.75", "-i", target, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"], null);
    const center = (32 * 64 + 32) * 3;
    assert.ok(frame[center] > 60 && frame[center + 2] > 60, "transition frame must contain both source colors");
    assert.ok(frame[0] > 60 && frame[2] > 60, "cover must not introduce black letterboxing");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
