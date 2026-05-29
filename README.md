# zarr-blend-example

A demo of two ways to animate a NOAA HRRR weather forecast read **live from Zarr
in the browser**. It renders the 48-hour cloud-cover forecast as a
`deck.gl-raster` map over a dark basemap and contrasts two ways of moving between
the hourly forecast frames:

| **Frame-by-frame** | **Smoothed** |
| --- | --- |
| Snaps to each hourly frame. The picture jumps once per step. | Cross-fades continuously between frames on the GPU. The picture flows. |

A bottom bar holds **play/pause**, a **scrubber** to seek to any forecast hour,
and a toggle between two **view modes**:

- **Side by side** — two maps, frame-by-frame on the left, smoothed on the right,
  cameras linked so panning/zooming one moves the other.
- **Split** — one global map with a draggable swipe handle: frame-by-frame on the
  left of the divider, smoothed on the right.

A loading indicator shows while forecast data is fetching.

![Split view: frame-by-frame on the left, smoothed on the right](docs/preview.png)

```bash
pnpm install
pnpm dev
```

The app reads a [NOAA HRRR 48-hour forecast](https://source.coop/dynamical/noaa-hrrr-forecast-48-hour)
Zarr store directly over HTTPS — no backend, no API key. The store is chunked so
that **one fetch returns all 49 hourly frames** for an init time. Those frames
upload to the GPU once as a single `2d-array` `r32float` texture (depth = 49), so
every animation frame after that is just a texture lookup — no further network
traffic, no re-uploads. That single GPU-resident texture is what makes the
blending below essentially free.

## How the smoothing works

Every map is driven by **one shared animation clock**
([`src/hooks/useFrameClock.ts`](src/hooks/useFrameClock.ts)). While playing, a
`requestAnimationFrame` loop advances a continuous **playhead position**:

```ts
position = (position + dt * framesPerSec) % 49   // a float in [0, 49)
```

Pausing tears the loop down (the playhead freezes); the scrubber seeks the
playhead directly. Because every map reads the same `position`, they stay
phase-locked. What each one does with it is the whole story.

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

## How split mode works

Split mode shows the two techniques on one map. It stacks two full-screen maps
that share a single camera and an identical basemap — so they read as one global
map — and clips the top one with CSS `clip-path: inset(0 0 0 <fraction>%)` to
reveal only the portion right of the divider. The bottom map carries the
frame-by-frame layer (seen on the left), the top map the smoothed layer (seen on
the right); a draggable handle moves the seam. Because both maps render the same
camera, the seam is invisible except in the forecast data itself.

This is deliberately *not* deck.gl's `ClipExtension` (as in
[`vermont-cog-comparison`](https://github.com/developmentseed/deck.gl-raster/tree/main/examples/vermont-cog-comparison)):
the `deck.gl-raster` `ZarrLayer`'s custom shader pipeline doesn't expose geometry
to the extension's per-pixel clip, so an in-shader clip discards every fragment.
Clipping the map element instead reuses the exact, proven single-map render path.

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
