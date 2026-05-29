# zarr-blend-example

A side-by-side demo of two ways to animate a NOAA HRRR weather forecast read
**live from Zarr in the browser**. The screen splits down the middle; both halves
render the same 48-hour cloud-cover forecast as a `deck.gl-raster` map over a
dark basemap. They differ in one thing only — how they move between forecast
frames:

| Left — **Frame-by-frame** | Right — **Smoothed** |
| --- | --- |
| Snaps to each hourly frame. The picture jumps once per step. | Cross-fades continuously between frames on the GPU. The picture flows. |

The two maps' cameras are linked: pan or zoom one and the other follows.

![Split view: frame-by-frame on the left, smoothed on the right](docs/preview.png)

## Run it

```bash
pnpm install
pnpm dev
```

Open the printed URL. The app reads the Zarr store directly over HTTPS — no
backend, no API key.

```bash
pnpm build     # type-check + production bundle into dist/
pnpm preview   # serve the production build locally
```

## The data

[NOAA HRRR forecast, 48 hour](https://source.coop/dynamical/noaa-hrrr-forecast-48-hour)
(via [dynamical.org](https://dynamical.org/catalog/noaa-hrrr-forecast-48-hour/)),
served on Source Cooperative as a **Zarr v3** store with CORS enabled and HTTP
range requests — so [`zarrita`](https://github.com/manzt/zarrita.js) can read it
straight from the browser.

The grid is Lambert Conformal Conic (1059 × 1799 cells at 3 km over the
continental US). Each variable is chunked `[1, 49, 1059, 1799]`:

> **One chunk holds all 49 hourly forecast frames** for a single init time across
> the whole grid.

That chunking is the key to the whole demo. A single fetch returns the entire
animation. The 49 frames are uploaded once to the GPU as one `2d-array`
`r32float` texture (depth = 49), and from then on every animation frame is just a
texture lookup — no further network traffic, no re-uploads.

Reprojection from Lambert Conformal Conic to the map's Web Mercator is handled
for free by [`@developmentseed/deck.gl-zarr`](https://www.npmjs.com/package/@developmentseed/deck.gl-zarr)'s
`ZarrLayer`, driven by the GeoZarr `proj:wkt2` metadata in
[`src/hrrr/metadata.ts`](src/hrrr/metadata.ts). Both panes share this exact
loading + reprojection path; they diverge only in a single shader module.

## How the smoothing works

Both panes are driven by **one shared animation clock**. A single
`requestAnimationFrame` loop in [`src/App.tsx`](src/App.tsx) converts elapsed
wall-clock time into a continuous **playhead position**:

```ts
position = (elapsedSeconds * framesPerSec) % 49   // a float in [0, 49)
```

Because both panes read the same `position`, they stay phase-locked. What each
pane does with it is the whole story.

### Frame-by-frame (left): snap to an integer layer

The discrete pane floors the playhead and samples that one depth slice of the
array texture
([`src/hrrr/sampleTexture2DArray.ts`](src/hrrr/sampleTexture2DArray.ts)):

```glsl
float v = texture(dataTex, vec3(geometry.uv, layerIndex)).r;  // layerIndex = floor(position)
```

Its render only updates when `floor(position)` changes — once per forecast hour
of playback. Between those moments nothing moves, so the eye sees a hard cut from
hour _N_ to hour _N+1_. This is how
[`kentstephen/zarr-road-risk`](https://github.com/kentstephen/zarr-road-risk/tree/23a3cd791b579e1f47e39a069a642522889fbaed)
animates the same dataset.

### Smoothed (right): interpolate between two layers on the GPU

The smoothed pane keeps the **fractional** part of the playhead and blends the
two frames straddling it, per pixel, in the fragment shader
([`src/hrrr/sampleTexture2DArrayBlend.ts`](src/hrrr/sampleTexture2DArrayBlend.ts)):

```glsl
float idxA = floor(position);
float idxB = mod(idxA + 1.0, frameCount);
float t    = position - idxA;                       // blend factor in [0, 1)

float a = texture(dataTex, vec3(geometry.uv, idxA)).r;   // this hour's value
float b = texture(dataTex, vec3(geometry.uv, idxB)).r;   // next hour's value
float v = mix(a, b, t);                             // linear cross-fade
```

`position` advances every animation frame, so `t` sweeps smoothly from 0 toward 1
between each pair of forecast hours, and `v` glides with it. At `t = 0.25` every
pixel shows a value one-quarter of the way from this hour to the next.

This is the technique from
[`alukach/firesmoke`](https://github.com/alukach/firesmoke/blob/5f780cf357bf6dd126a3f1e26cd3613dd55c0c3a/viewer/src/Pm25Layer.ts#L87-L89),
whose layer blends two PM2.5 frames with `mix(pm25A, pm25B, tMix)`. The only
adaptation here is the source of the two samples: instead of two separate
bitmaps, they are two **depth slices of one array texture** — both already
resident on the GPU.

### Why interpolate on the GPU

- **Cheap.** `mix()` is one instruction per pixel. Smoothing costs essentially
  nothing on top of drawing the frame.
- **Decoupled frame rates.** Forecast data has an hourly cadence and plays back
  at a handful of frames per second, but the cross-fade renders at the display's
  full refresh rate. The smoothness is independent of the data's resolution.
- **No churn.** Both frames already live in the array texture, so a sub-frame
  step changes a single uniform (`position`) — no decoding, no re-upload, no
  garbage. The discrete pane, by contrast, swaps an integer; the smoothed pane
  reuses the identical texture and just nudges a float.

## How the maps stay linked

`App` owns one `viewState` (longitude, latitude, zoom, bearing, pitch). Each map
is a controlled [`react-map-gl`](https://visgl.github.io/react-map-gl/) `<Map>`:
it renders from that shared `viewState` and reports user gestures through
`onMove`. Whichever map the user drags writes the shared `viewState`; the other
map re-renders from the new value. Programmatically setting a map's view does not
re-fire `onMove`, so a shared value needs no feedback guard.

## Deployment

[`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) builds with pnpm
and publishes `dist/` to GitHub Pages on every push to `main`, using the official
Pages actions. Set the repository's **Settings → Pages → Source** to **GitHub
Actions**. The Vite `base` is `/zarr-blend-example/` so assets resolve under the
project's Pages path.

## Project layout

```
src/
  App.tsx                          shared clock, linked camera, split layout
  components/
    MapPane.tsx                    one map + one ZarrLayer (discrete or blend)
    DeckGlOverlay.tsx              deck.gl ↔ react-map-gl glue
  hrrr/
    metadata.ts                    GeoZarr/projection metadata, store URL, field
    selection.ts                   pin init_time, keep all 49 leads
    getTileData.ts                 fetch one chunk → 2d-array texture (49 layers)
    frameClock.ts                  elapsed time → playhead position
    sampleTexture2DArray.ts        discrete sampler (frame-by-frame)
    sampleTexture2DArrayBlend.ts   blended sampler (mix between two frames)
    filterRange.ts                 drop clear-sky pixels
    renderTile.ts                  assemble the deck.gl-raster pipelines
```

## Credits

- Data: [dynamical.org](https://dynamical.org) / NOAA NWS NCEP HRRR, on
  [Source Cooperative](https://source.coop).
- Frame-by-frame Zarr-on-deck.gl approach and the LCC reprojection metadata:
  [kentstephen/zarr-road-risk](https://github.com/kentstephen/zarr-road-risk).
- GPU frame-blending technique: [alukach/firesmoke](https://github.com/alukach/firesmoke).
- Rendering: [deck.gl](https://deck.gl),
  [`@developmentseed/deck.gl-raster`](https://www.npmjs.com/package/@developmentseed/deck.gl-raster) +
  [`deck.gl-zarr`](https://www.npmjs.com/package/@developmentseed/deck.gl-zarr),
  [MapLibre](https://maplibre.org), basemap by [CARTO](https://carto.com).
