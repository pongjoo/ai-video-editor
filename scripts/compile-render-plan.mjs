// JSON-only adapter used by the Python worker. No archive extraction, filesystem
// publication or third-party npm dependencies live at this boundary.
import { buildFfmpegRenderPlan } from "../src/lib/projectRenderPlan.js";
try {
  let input = "";
  for await (const chunk of process.stdin) {
    input += chunk;
    if (input.length > 8 * 1024 * 1024) throw new Error("Render request exceeds limit");
  }
  const request = JSON.parse(input);
  const plan = buildFfmpegRenderPlan({ ...request, extractedFiles: new Map(request.files) });
  process.stdout.write(JSON.stringify({ ok: true, plan }));
} catch (error) {
  process.stdout.write(JSON.stringify({ ok: false, code: error.code || "INVALID_PROJECT", message: error.message }));
  process.exitCode = 1;
}
