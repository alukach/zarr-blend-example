# Zarr Blend Split-View Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** A full-screen, split-down-the-middle React app where both halves render the same NOAA HRRR 48-hour forecast as a deck.gl-raster map — left frame-by-frame, right GPU cross-fade smoothed — with linked camera and auto-deploy to GitHub Pages.

**Architecture:** Both panes share one zarr-loading + LCC→Web-Mercator reprojection path (`@developmentseed/deck.gl-zarr` `ZarrLayer` + GeoZarr `proj:wkt2` metadata, ported from `kentstephen/zarr-road-risk`). One chunk fetch yields all 49 forecast frames as a `2d-array` r32float GPU texture. A shared `requestAnimationFrame` clock produces a continuous `position ∈ [0,49)`. The left pane floors it (discrete steps) via the `SampleTexture2DArray` module; the right pane uses the fraction via a new `SampleTexture2DArrayBlend` module that does `mix(layerA, layerB, fract)` — firesmoke's interpolation. A shared controlled `viewState` links both cameras.

**Tech Stack:** React 19, TypeScript, Vite, pnpm, maplibre-gl, react-map-gl/maplibre, @deck.gl/core + @deck.gl/mapbox, @developmentseed/deck.gl-raster, @developmentseed/deck.gl-zarr, @luma.gl/core, zarrita, vitest.

---

## Verification model

Each task ends with one or more of:
- `pnpm typecheck` (`tsc --noEmit`) — must pass.
- `pnpm test` — vitest unit tests for pure functions; must pass.
- `pnpm build` — production build; must succeed.
- Dev-server smoke (`pnpm dev`, load page, observe) at integration milestones.
Commit after each green task.

---

### Task 1: Scaffold pnpm + Vite + React + TS project

**Files:**
- Create: `package.json`, `pnpm-lock.yaml`, `tsconfig.json`, `tsconfig.node.json`, `vite.config.ts`, `index.html`, `.gitignore`, `src/main.tsx`, `src/App.tsx`, `src/vite-env.d.ts`

**Steps:**
1. `pnpm create vite . --template react-ts` (into current dir), then prune boilerplate.
2. Add deps (versions matching zarr-road-risk):
   `@deck.gl/core @deck.gl/mapbox @developmentseed/deck.gl-raster @developmentseed/deck.gl-zarr @luma.gl/core maplibre-gl react-map-gl zarrita`
   dev: `vitest @types/react @types/react-dom typescript vite @vitejs/plugin-react`.
3. `vite.config.ts`: set `base: '/zarr-blend-example/'`, react plugin, vitest `test.environment: 'node'`.
4. Add scripts: `dev`, `build` (`tsc -b && vite build`), `typecheck` (`tsc --noEmit`), `test` (`vitest run`), `preview`.
5. `.gitignore`: `node_modules`, `dist`.
6. Replace `src/App.tsx` with a placeholder `<div>` full-screen.
7. `index.html`: title "HRRR Frame Blending", root div, `html,body,#root{height:100%;margin:0}`.

**Verify:** `pnpm install` → `pnpm typecheck` passes → `pnpm build` succeeds.
**Commit:** `chore: scaffold vite + react + ts project with pnpm`

---

### Task 2: HRRR metadata module (ported, trimmed)

**Files:**
- Create: `src/hrrr/metadata.ts`
- Test: `src/hrrr/metadata.test.ts`

Port from zarr-road-risk `gefs/metadata.ts`, keeping ONLY what this app needs:
`HRRR_WKT`, `HRRR_GEOZARR_ATTRS`, `HRRR_GRID`, `HRRR_LEAD_TIME_COUNT` (49),
`ZARR_URL`, `INIT_TIME_ORIGIN` + `initTimeIdxFromDate`, and a single `FIELD`
constant for `total_cloud_cover_atmosphere` (colormapIndex `blues`, rescale 0–100,
`hideAtOrBelow: 0`). Drop the multi-field picker, LCR bands beyond the one variable,
and date-input helpers not used.

**Steps:**
1. Write `src/hrrr/metadata.test.ts`: assert `HRRR_LEAD_TIME_COUNT === 49`;
   `initTimeIdxFromDate(new Date('2018-07-13T12:00:00Z'), 100) === 0`;
   `initTimeIdxFromDate(new Date('2018-07-13T18:00:00Z'), 100) === 1` (6 h step);
   `HRRR_GEOZARR_ATTRS['spatial:shape']` equals `[1059, 1799]`.
2. `pnpm test` → FAIL (module missing).
3. Implement `src/hrrr/metadata.ts`.
4. `pnpm test` → PASS. `pnpm typecheck` → PASS.

**Commit:** `feat: add HRRR geozarr metadata`

---

### Task 3: Frame clock helper (pure, unit-tested)

**Files:**
- Create: `src/hrrr/frameClock.ts`
- Test: `src/hrrr/frameClock.test.ts`

`positionFromElapsed(elapsedMs, framesPerSec, frameCount): number` returns
`((elapsedMs/1000)*framesPerSec) % frameCount`, always in `[0, frameCount)`.
Also `frameIndices(position, frameCount): { idxA, idxB, t }` with
`idxA = floor(position) % frameCount`, `idxB = (idxA+1) % frameCount`,
`t = position - floor(position)`.

**Steps:**
1. Test: at `elapsed=0` → position 0; wrap at `frameCount`; `frameIndices(48.25,49)` →
   `{idxA:48, idxB:0, t:0.25}`; `frameIndices(0,49)` → `{idxA:0,idxB:1,t:0}`.
2. `pnpm test` → FAIL.
3. Implement.
4. `pnpm test` → PASS.

**Commit:** `feat: add frame clock + interpolation index math`

---

### Task 4: Port tile loading + base sampler module

**Files:**
- Create: `src/hrrr/getTileData.ts` (port of zarr-road-risk `gefs/get-tile-data.ts`)
- Create: `src/hrrr/sampleTexture2DArray.ts` (port of `gpu/sample-texture-2d-array.ts`)
- Create: `src/hrrr/selection.ts` (port of `gefs/selection.ts`)

Port verbatim (adjust import paths). These create the depth-49 `2d-array`
`r32float` texture and the discrete-layer sampler (frame-by-frame module).

**Verify:** `pnpm typecheck` passes (no unit test — these touch GPU/zarr types).
**Commit:** `feat: port zarr tile loading and discrete-frame sampler`

---

### Task 5: Blend sampler module (firesmoke `mix`)

**Files:**
- Create: `src/hrrr/sampleTexture2DArrayBlend.ts`
- Test: `src/hrrr/sampleTexture2DArrayBlend.test.ts`

A `ShaderModule` like `SampleTexture2DArray` but with `position` + `frameCount`
uniforms. Fragment inject:

```glsl
float idxA = floor(sampleTexture2DArrayBlend.position);
float idxB = mod(idxA + 1.0, sampleTexture2DArrayBlend.frameCount);
float t    = sampleTexture2DArrayBlend.position - idxA;
float a = texture(dataTex, vec3(geometry.uv, idxA)).r;
float b = texture(dataTex, vec3(geometry.uv, idxB)).r;
float v = mix(a, b, t);
if (isnan(a) || isnan(b)) discard;
color = vec4(v, v, v, 1.0);
```

`getUniforms` passes `position`, `frameCount`, `dataTex`.

**Steps:**
1. Test: assert module `name`, `uniformTypes` has `position:'f32'` & `frameCount:'f32'`,
   `getUniforms({position:3.5,frameCount:49,dataTex})` returns those values, and the
   `fs` inject string contains `mix(a, b, t)`. (String/shape assertions — no GPU.)
2. `pnpm test` → FAIL.
3. Implement.
4. `pnpm test` → PASS. `pnpm typecheck` → PASS.

**Commit:** `feat: add GPU frame-blending sampler module`

---

### Task 6: renderTile pipelines for both modes

**Files:**
- Create: `src/hrrr/renderTile.ts`

Two factories returning deck.gl-raster pipelines (sample → FilterRange(hide ≤0)
→ LinearRescale(0–100) → Colormap blues):
- `makeDiscreteRenderTile({ layerIndex, colormapTexture })` using `SampleTexture2DArray`.
- `makeBlendRenderTile({ position, frameCount, colormapTexture })` using `SampleTexture2DArrayBlend`.

Reuse `FilterRange` from deck.gl-raster gpu-modules if available; else port the tiny
`filter-range.ts` from zarr-road-risk into `src/hrrr/filterRange.ts`.

**Verify:** `pnpm typecheck` passes.
**Commit:** `feat: add discrete and blended render pipelines`

---

### Task 7: Single MapPane component

**Files:**
- Create: `src/components/DeckGlOverlay.tsx` (port, ~10 lines)
- Create: `src/components/MapPane.tsx`

`MapPane` props: `arr` (opened zarr.Array), `colormapTexture`, `mode: 'discrete'|'blend'`,
`position`, `selection`, `viewState`, `onMove`, `label`. Renders a `react-map-gl/maplibre`
`<Map>` (CARTO dark-matter, controlled by `viewState` + `onMove`, `attributionControl`
sized small) containing a `<DeckGlOverlay interleaved>` with one `ZarrLayer`. Pipeline +
`updateTriggers` chosen by `mode`: discrete keys on `Math.floor(position)`; blend keys on
`position`. A small corner badge shows `label`.

**Verify:** `pnpm typecheck` passes.
**Commit:** `feat: add MapPane with mode-selectable ZarrLayer`

---

### Task 8: App — split layout, shared clock, linked camera, colormap/device boot

**Files:**
- Modify: `src/App.tsx`
- Create: `src/App.css`

1. Boot: load CARTO colormap sprite → `colormapImage`; on deck `onDeviceInitialized`
   → `device`; build `colormapTexture`. Open the single zarr array via
   `zarr.withConsolidatedMetadata` + `zarr.open.v3`. Pin `initTimeIdx` to a recent date.
2. Shared clock: `requestAnimationFrame` loop storing `position` (via state, throttled to
   rAF) using `positionFromElapsed(now-start, FPS, 49)`. `FPS` ≈ 4.
3. Shared `viewState` (lng −96, lat 39, zoom 3.6). `handleMove(which)` writes viewState
   with a ref-guard so the echoed `onMove` from the partner map doesn't loop.
4. Layout: flex row, two `MapPane` at 50% width, a 2px divider. Left `mode="discrete"`,
   right `mode="blend"`. Labels "Frame-by-frame" / "Smoothed".

**Verify:** `pnpm typecheck` + `pnpm build` pass.
**Commit:** `feat: split-view app with shared clock and linked camera`

---

### Task 9: Dev-server smoke check

**Steps (manual, no commit):**
1. `pnpm dev`, open the app.
2. Confirm: two maps side by side; both show cloud-cover raster over CONUS;
   left visibly steps frame-to-frame while right cross-fades smoothly; panning/zooming
   one map moves the other in lockstep.
3. Check the browser console for zarr fetch / WebGL errors; fix any.

If issues: use superpowers:systematic-debugging.

---

### Task 10: GitHub Actions → Pages

**Files:**
- Create: `.github/workflows/deploy.yml`

Workflow on `push: branches: [main]` + `workflow_dispatch`. Permissions
`pages: write`, `id-token: write`. Job: checkout → `pnpm/action-setup` →
`actions/setup-node` (node 20, cache pnpm) → `pnpm install --frozen-lockfile` →
`pnpm build` → `actions/configure-pages` → `actions/upload-pages-artifact` (path `dist`)
→ `actions/deploy-pages`. Concurrency group `pages`.

**Verify:** `pnpm build` locally produces `dist/` with asset URLs under
`/zarr-blend-example/`. (Workflow runs on push.)
**Commit:** `ci: deploy to github pages on push to main`

---

### Task 11: README

**Files:**
- Modify: `README.md`

Cover: what the app shows; the split view; data source + zarr v3 / one-chunk-=-49-frames
detail; **how smoothing works** (shared rAF → fractional `position`; left snaps to
`floor`, right does GPU `mix(layerA, layerB, fract)` per-pixel in the fragment shader;
the firesmoke lineage and why GPU `mix` beats CPU frame swaps); linked camera; local dev
(`pnpm install`, `pnpm dev`); deployment (Pages on push to main); credits to
zarr-road-risk and firesmoke. Apply elements-of-style:writing-clearly-and-concisely.

**Verify:** read-through.
**Commit:** `docs: document smoothing technique and usage`

---

### Task 12: Finish

Use superpowers:verification-before-completion (run `pnpm typecheck`, `pnpm test`,
`pnpm build` and confirm green), then superpowers:finishing-a-development-branch.
