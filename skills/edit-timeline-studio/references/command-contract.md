# Agent command contract

Use JSON as a transport-neutral plan. The CLI and bundled MCP server call the same application service.

## Plan envelope

```json
{
  "schemaVersion": 1,
  "project": "/absolute/path/project.timeline",
  "baseRevision": 12,
  "dryRun": false,
  "operations": [
    {
      "id": "op-001",
      "type": "visual.trim",
      "clipId": "visual-123",
      "sourceIn": 1.2,
      "sourceOut": 8.4
    }
  ],
  "output": {
    "project": "/absolute/path/project-edited.timeline"
  }
}
```

All times are finite seconds. IDs are stable across reads and writes. A repeated operation ID must return its prior result without applying twice.

The standalone `validate_edit_plan.mjs` checks transport shape only. `project.diff` is the authoritative project-aware validation step: it uses the same registry and reducers as `project.run`, rejects unsupported operations, checks revision and clip/track preconditions, and never writes an archive.

## Minimum read commands

- `project.inspect`: format version, revision, duration, ratio, tracks, media inventory, warnings
- `track.inspect`: ordered or timed clip summaries for one track
- `clip.inspect`: source mapping, timing, transforms, effects, links, analysis records
- `transcript.inspect`: timestamped words/segments and speakers
- `project.diff`: predicted state changes, duration changes, and validation warnings

## Implemented write operations

- `asset.import`
- `visual.append`, `visual.insert`, `visual.trim`, `visual.split`, `visual.reorder`
- `overlay.add`, `timed.move`, `timed.resize`
- `clip.delete`, `clip.set_property`, `clip.set_speed`, `clip.set_muted`
- `caption.add`, `caption.update`, `caption.link_audio`, `caption.unlink_audio`
- `transition.set`, `track.set_visibility`, `track.set_locked`
- `project.set_ratio`

Use [../docs/command-reference.md](../docs/command-reference.md) for required fields and current media-import limits. Do not invent operation types not listed there.

Caption operations must preserve the speech-link invariant. `caption.add` and `caption.update` require a valid `audioClipId` unless the same transaction links the caption to an audible speech clip. Existing source dialogue may be linked directly; Agent-authored text requires a generated or recorded voiceover asset first. Reject unlinking that would leave a visible caption silent, linking to non-speech or silent audio, duplicate voiceover over the transcribed source speech, and caption ranges outside the linked spoken interval.

## Planned operations

- `caption.generate`
- `audio.separate`, `voice.generate`, `music.add`
- multi-file Voiceover media storage
- richer `project.render` coverage, structured progress events, and cancellation reporting

`project.render` is implemented as a separate versioned request rather than a write operation inside `project.run`. Its first deterministic local path renders the portable Visuals, Voiceover, and Music subset to H.264/AAC MP4 and rejects unsupported composition features. Until richer rendering and generation enter the shared services, use the browser workflow for captions, stickers, overlays, effects, ASR/TTS, and other AI generation.

### Local render subset (2026-10-26)

- Visuals: source trim, constant 0.25–4× speed, explicit `hold-last-frame`, `cover` / `contain` / `fill`, and `fade` transitions. Fade overlays the next clip's head on the previous tail without shortening the timeline; the next clip then plays in full.
- Audio: source trim, constant speed, explicit source looping, start offset, volume (including zero), and fade in/out. Enabled speed curves, transforms/cropping, captions, richer transitions and effects remain unsupported and fail explicitly.
- Publication: FFprobe decodes/counts frames and checks dimensions, duration and audio before publishing the temporary MP4. Existing destinations fail with `OUTPUT_EXISTS`; callers must use a new versioned filename. Publication uses a same-filesystem hard link; filesystems without hard-link support fail without replacing the existing destination.
- Verification: `npm run test:render` requires local `ffmpeg` and `ffprobe`. It renders generated fixtures, checks pixels/audio and exercises CLI publication; it does not touch production media. This CLI is not yet integrated into the main application's asynchronous render/output-library flow.

## Result envelope

```json
{
  "ok": true,
  "revision": 13,
  "appliedOperationIds": ["op-001"],
  "warnings": [],
  "artifacts": {
    "project": "/absolute/path/project-edited.timeline"
  }
}
```

On failure, return `ok: false`, a stable error `code`, a human-readable `message`, the failing `operationId`, and no partial state unless the operation explicitly permits partial output.

## Architectural rule

Do not implement CLI and MCP editing separately. The bundled MCP server must remain a thin transport over the CLI's single command registry, pure project-state reducers, and shared validation. The React UI should eventually dispatch those same commands so manual and Agent edits cannot diverge.
