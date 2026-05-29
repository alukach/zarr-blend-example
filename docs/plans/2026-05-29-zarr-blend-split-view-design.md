# Zarr Blend Split-View — Design

Date: 2026-05-29

## Goal

A single-page React app showing a full-screen, split-down-the-middle view. Both
halves render the same NOAA HRRR 48-hour forecast (dynamical.org / source.coop)
as a deck.gl-raster map, animating through the 49 hourly forecast frames:

- **Left** — frame-by-frame stepping (discrete), mirroring `kentstephen/zarr-road-risk`.
- **Right** — GPU cross-fade smoothing between consecutive frames, mirroring the
  `mix()` interpolation in `alukach/firesmoke` `Pm25Layer`.

The two maps' camera (zoom/pan/bearing/pitch) are linked: moving one moves the other.

## Data

- Store: `https://data.source.coop/dynamical/noaa-hrrr-forecast-48-hour/v0.1.0.zarr`
  (zarr **v3**, consolidated metadata, CORS `*`, range requests — browser-readable
  directly via `zarrita`, no proxy).
- Variable: **`total_cloud_cover_atmosphere`** (zarr-road-risk's default field).
  Colormap `blues`, rescale 0–100%, clear-sky pixels (≤0) discarded so the basemap
  shows through.
- Grid: Lambert Conformal Conic, 1059 (y) × 1799 (x), 3 km. Each variable chunk is
  `[1, 49, 1059, 1799]` → **one fetch returns all 49 frames** for an init_time.
- init_time pinned to a recent forecast; `lead_time` (49 frames) is the animation axis.

## Architecture

```
App
├─ shared animation clock (rAF) → position ∈ [0, 49)
├─ shared viewState (longitude, latitude, zoom, bearing, pitch)
├─ MapPane "frame"    → <Map> + ZarrLayer(SampleTexture2DArray,  layerIndex=floor(position))
└─ MapPane "smoothed" → <Map> + ZarrLayer(SampleTexture2DArrayBlend, position)
```

Both panes use the identical loading + reprojection path from zarr-road-risk:

- `@developmentseed/deck.gl-zarr` `ZarrLayer` + `HRRR_GEOZARR_ATTRS`
  (`spatial:transform`, `proj:wkt2`) handle **LCC → Web Mercator reprojection**.
- `getTileData` slices `{ init_time: idx, lead_time: null }` and uploads a
  `2d-array` `r32float` texture (depth 49).
- `renderTile` builds a deck.gl-raster pipeline: sample → LinearRescale → Colormap.

The **only** difference between the two panes is the first module in that pipeline.

### Frame-by-frame (left)

Reuse zarr-road-risk's `SampleTexture2DArray` (samples one integer layer). Its
`layerIndex` updateTrigger keys on `Math.floor(position)`, so it re-renders only
when the integer frame changes → visibly discrete steps.

### Smoothing (right)

New shader module `SampleTexture2DArrayBlend`:

```glsl
float idxA   = floor(position);
float idxB   = mod(idxA + 1.0, frameCount);
float t      = position - idxA;            // tMix, the firesmoke blend factor
float a      = texture(dataTex, vec3(geometry.uv, idxA)).r;
float b      = texture(dataTex, vec3(geometry.uv, idxB)).r;
float v      = mix(a, b, t);               // == firesmoke mix(pm25A, pm25B, tMix)
```

Its `position` uniform updates every animation tick → continuous per-pixel
cross-fade. NaN samples are discarded (matching `SampleTexture2DArray`).

### Shared clock

One `requestAnimationFrame` loop owns a continuous `position` that advances at a
fixed frames/sec and wraps modulo 49. Both panes read it from the same source, so
they stay phase-locked. Left floors it; right uses the fraction.

### Linked camera

A single `viewState` in `App`. Each `<Map>` is controlled (`{...viewState}` +
`onMove`). On move, the moving map writes `viewState`; a ref-guard ignores the
echoed `onMove` from the other map to prevent feedback loops.

## Stack

Match zarr-road-risk: React 19 + TypeScript + Vite, `pnpm`, `maplibre-gl`,
`react-map-gl/maplibre`, `@deck.gl/core` + `@deck.gl/mapbox`,
`@developmentseed/deck.gl-raster`, `@developmentseed/deck.gl-zarr`,
`@luma.gl/core`, `zarrita`. Basemap: CARTO dark-matter.

## Deployment

GitHub Actions on push to `main`: pnpm install → `vite build` (with
`base: '/zarr-blend-example/'`) → official Pages actions
(`configure-pages` / `upload-pages-artifact` / `deploy-pages`). Pages source =
GitHub Actions.

## README

Documents the smoothing: one chunk = 49 frames as a `2d-array` texture; a shared
rAF clock yields a fractional `position`; left snaps to `floor`, right does GPU
`mix(layerA, layerB, fract)`. Contrasts discrete stepping vs. continuous cross-fade
and notes the firesmoke lineage.

## Out of scope (YAGNI)

No playback UI (auto-play only, per request), no variable picker, no LCR/roads
side-channel, no init-time selector, no tests beyond a build check.
