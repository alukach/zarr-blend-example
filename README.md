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

The active view mode is held in the URL (`?mode=split` / `?mode=side-by-side`)
and defaults to **split**, so a view can be bookmarked or shared. A loading
indicator shows while forecast data is fetching.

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

Both modes share one fragment-shader module
([`src/hrrr/sampleColormapBlend.ts`](src/hrrr/sampleColormapBlend.ts)) that
samples the array texture, colormaps it, and derives a soft coverage alpha. The
only difference is a `blend` flag.

### Frame-by-frame: snap to an integer layer

With `blend = 0` the module floors the playhead and shows that single depth
slice, re-rendering only when `floor(position)` changes — once per forecast hour.
Between those moments nothing moves, so the eye sees a hard cut from hour _N_ to
_N+1_. This is how
[`kentstephen/zarr-road-risk`](https://github.com/kentstephen/zarr-road-risk/tree/23a3cd791b579e1f47e39a069a642522889fbaed)
animates the same dataset.

### Smoothed: cross-fade two colormapped frames

With `blend = 1` the module keeps the **fractional** part of the playhead and
cross-fades the two frames straddling it, per pixel:

```glsl
float idxA = floor(position);
float idxB = mod(idxA + 1.0, frameCount);
float t    = position - idxA;                  // blend factor in [0, 1)

vec4 sa = shade(texture(dataTex, vec3(uv, idxA)).r);  // colormapped RGBA + alpha
vec4 sb = shade(texture(dataTex, vec3(uv, idxB)).r);

float outA  = mix(sa.a, sb.a, t);
vec3  outRGB = mix(sa.rgb * sa.a, sb.rgb * sb.a, t) / outA;   // premultiplied fade
```

`position` advances every animation frame, so `t` sweeps from 0 toward 1 between
each pair of forecast hours and the picture glides with it. This follows
[`alukach/firesmoke`](https://github.com/alukach/firesmoke/blob/5f780cf357bf6dd126a3f1e26cd3613dd55c0c3a/viewer/src/Pm25Layer.ts#L87-L89),
which cross-fades two frames with `mix(pm25A, pm25B, tMix)` — here the two samples
are **depth slices of one array texture**, both already resident on the GPU.

### Cross-fade colors, not raw values (edges + nodata)

A subtle but important detail: each frame is **colormapped first, then the two
RGBA results are cross-faded** — rather than mixing the two raw values and
colormapping once. Cloud cover has sharp 0↔high edges that jump position between
frames; mixing raw values synthesizes intermediate low values that the `Blues`
ramp renders near-white, and a hard transparency cutoff makes that thin fringe
*pop* on and off every frame — visibly jerky white edges. Colormapping first
avoids the synthesized values, and a **soft coverage alpha**
(`smoothstep(0, alphaRamp, value)`, fully transparent at 0% cloud) lets edges
fade through transparency instead of popping. The same `shade()` treats `NaN`
nodata as fully transparent, so the data's masked regions (and the model's domain
boundary) fade gracefully too.

### Why interpolate on the GPU

- **Cheap.** The cross-fade is a handful of instructions per pixel — essentially
  free on top of drawing the frame.
- **Decoupled frame rates.** Forecast data has an hourly cadence and plays back
  at a handful of frames per second, but the cross-fade renders at the display's
  full refresh rate. The smoothness is independent of the data's resolution.
- **No churn.** Both frames already live in the array texture, so a sub-frame
  step changes a single uniform (`position`) — no decoding, no re-upload, no
  garbage. The frame-by-frame mode just floors the same playhead.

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
