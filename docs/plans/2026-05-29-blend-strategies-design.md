# Blend Strategies — Design

Date: 2026-05-29

## Goal

The smoothed side currently cross-fades (dissolves) between frames, which ghosts
on moving edges instead of translating them. Add a runtime-selectable set of
blend strategies so the smoothed side can be compared, including a motion-based
one that makes edges actually move. Document each strategy in code, UI, and README.

## Strategies (smoothed side)

All run in one fragment-shader module, branched by a `strategy` int uniform.
The frame-by-frame side keeps a fixed `floor` strategy.

| Strategy | Shader behavior |
| --- | --- |
| **Optical-flow warp** (default) | Estimate per-pixel motion from frame A's spatial gradients + the A→B temporal difference (brightness-constancy / normal flow): `flow = -It·∇A / (|∇A|²+ε)`, clamped. Warp A forward by `t·flow` and B back by `(1−t)·flow`, then blend. Edges translate toward their next position. Aperture-problem artifacts in swirly/noisy regions. |
| **Cross-fade** | Colormap each frame, premultiplied alpha dissolve by `t`. Current behavior; ghosts on motion. |
| **Value interpolation** | `mix(valueA, valueB, t)` then colormap. Single intensity ramps; features grow/shrink in place, no double image. |
| **Nearest** | `round(position)` — show the closest frame, no interpolation. Baseline. |

`floor` (frame-by-frame) = `floor(position)`, the existing discrete reference.

All share the same `shade()` (rescale → colormap → soft coverage alpha, NaN →
transparent), so differences are purely the interpolation method.

## Why optical flow addresses the complaint

A dissolve fades the old shape out and the new shape in independently, so both
are partly visible mid-transition (the "new appears under the old" ghost) and the
edge never travels the gap. Motion-compensated warping moves each frame's content
toward the in-between time, so an edge slides from its old position to its new
one — like a higher frame rate of advecting cloud. It's an estimate (normal flow
only captures motion across edges), not ground-truth motion vectors.

## UI

- A **strategy dropdown** in the bottom control bar selects the smoothed side's
  strategy (applies to the right/smoothed map in both view modes).
- The smoothed badge's sub-label shows the active strategy's one-line description
  (documents it in-app).
- Default strategy: **optical-flow**.

## Components

- New: `src/hrrr/strategies.ts` (id, label, description, shader code — the single
  source of truth, reused by UI + docs).
- Rewrite: `src/hrrr/sampleColormapBlend.ts` (add `strategy` uniform + branches +
  flow), `src/hrrr/renderTile.ts` (one `makeRenderTile({strategy})`).
- Update: `src/hrrr/buildLayer.ts` (strategy param + per-strategy updateTriggers),
  `MapPane.tsx`, `SwipeMap.tsx`, `Controls.tsx`, `App.tsx`, `App.css`, `README.md`.

## Out of scope (YAGNI)

No multi-pass / iterative optical flow, no per-strategy tuning UI, no query-param
for strategy (mode stays in the query param; strategy is session state).
