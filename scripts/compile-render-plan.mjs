// JSON-only adapter used by the Python worker. No archive extraction, filesystem
// publication or third-party npm dependencies live at this boundary.
import { buildFfmpegRenderPlan } from "../src/lib/projectRenderPlan.js";
import {probeRenderMedia} from './probe-render-media.mjs';
try {
  let input = "";
  for await (const chunk of process.stdin) {
    input += chunk;
    if (input.length > 8 * 1024 * 1024) throw new Error("Render request exceeds limit");
  }
  const request = JSON.parse(input);
  const extractedFiles=new Map(request.files);
  const media=await probeRenderMedia(request.media,extractedFiles);
  const plan = buildFfmpegRenderPlan({ ...request, media, extractedFiles });
  process.stdout.write(JSON.stringify({ ok: true, plan }));
} catch (error) {
  process.stdout.write(JSON.stringify({ ok: false, code: error.code || "INVALID_PROJECT", message: error.message }));
  process.exitCode = 1;
}
