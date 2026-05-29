# zarr-blend-example

A demo of two ways to animate a NOAA HRRR weather forecast read **live from Zarr
in the browser**. It renders the 48-hour cloud-cover forecast as a
`deck.gl-raster` map over a dark basemap and contrasts two ways of moving between
the hourly forecast frames:

| **Frame-by-frame** | **Smoothed** |
| --- | --- |
| Snaps to each hourly frame. The picture jumps once per step. | Cross-fades continuously between frames on the GPU. The picture flows. |

A bottom bar holds **play/pause**, a **scrubber** to seek to any forecast hour,
a **speed** stepper (0.25×–4×), a **smoothing strategy** selector (see below),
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

Every map uses one fragment-shader module
([`src/hrrr/sampleColormapBlend.ts`](src/hrrr/sampleColormapBlend.ts)). It samples
the 49-frame array texture, combines the two frames straddling the playhead
according to a **strategy**, and ends every branch in the same `shade()` (rescale
→ colormap LUT → soft coverage alpha). So the only thing that varies between modes
and strategies is *how the two frames are combined*. The frame-by-frame side is
fixed to `floor`; the smoothed side's strategy is chosen from the bottom bar
(catalogued in [`src/hrrr/strategies.ts`](src/hrrr/strategies.ts)).

### Blend strategies

Given the two frames straddling the playhead (`A = floor(position)`,
`B = A + 1`) and the fraction `t = position − A`:

- **`floor` — frame-by-frame.** Show frame `A`; re-render only when `floor`
  changes, once per forecast hour. The hard cut you see on the left side. This is
  how [`kentstephen/zarr-road-risk`](https://github.com/kentstephen/zarr-road-risk/tree/23a3cd791b579e1f47e39a069a642522889fbaed)
  animates the dataset.
- **`nearest`.** Show `round(position)` — like `floor` but rounded. A
  no-interpolation baseline for the smoothed side.
- **`cross-fade`.** Colormap each frame, then premultiplied-alpha dissolve by `t`
  (`mix(colorA·αA, colorB·αB, t)`). The technique from
  [`alukach/firesmoke`](https://github.com/alukach/firesmoke/blob/5f780cf357bf6dd126a3f1e26cd3613dd55c0c3a/viewer/src/Pm25Layer.ts#L87-L89)
  (`mix(pm25A, pm25B, tMix)`). Simple, but a moving edge fades *out* at its old
  position while the new edge fades *in* elsewhere — both are partly visible
  mid-transition, so sharp features ghost rather than travel.
- **`value`.** `mix(valueA, valueB, t)` then colormap. One value ramps, so there's
  no double image — but features grow and shrink in place instead of moving.
- **`optical-flow` (default).** Estimate per-pixel motion from frame `A`'s spatial
  gradients and the `A→B` temporal difference — the brightness-constancy /
  *normal-flow* approximation — then warp the frames so edges **translate**:

  ```glsl
  float Ix = (A(uv+dx) - A(uv-dx)) * 0.5;     // spatial gradient of frame A
  float Iy = (A(uv+dy) - A(uv-dy)) * 0.5;
  float It = B(uv) - A(uv);                    // temporal difference
  vec2  flow = -It * vec2(Ix, Iy) / (Ix*Ix + Iy*Iy + eps);   // A→B displacement
  float v = mix(A(uv - flow*t), B(uv + flow*(1.0-t)), t);    // warp toward time t
  ```

  Each frame is advected toward the in-between time, so an edge slides from its
  old position to its new one — approximating what a higher frame rate of moving
  cloud would show, rather than a dissolve. It's an *estimate*: normal flow only
  captures motion across edges (the aperture problem), so rotation and noisy
  regions can warp imperfectly.

### Colormap first, and a soft alpha (edges + nodata)

`shade()` (and the `cross-fade` strategy) deliberately **colormap each frame
before combining**, rather than mixing raw values and colormapping once. Cloud
cover has sharp 0↔high edges that jump between frames; mixing raw values
synthesizes intermediate low values that the `Blues` ramp renders near-white, and
a hard transparency cutoff makes that thin fringe *pop* on and off every frame —
visibly jerky white edges. Deriving a **soft coverage alpha**
(`smoothstep(0, alphaRamp, value)`, fully transparent at 0% cloud) lets edges fade
through transparency instead of popping, and treats `NaN` nodata as transparent so
masked regions and the model's domain boundary fade gracefully.

### Why interpolate on the GPU

- **Cheap.** Each strategy is a handful of texture taps and instructions per pixel
  — essentially free on top of drawing the frame.
- **Decoupled frame rates.** Forecast data has an hourly cadence and plays back at
  a few frames per second (adjustable with the speed control), but interpolation
  renders at the display's full refresh rate, independent of the data resolution.
- **No churn.** All 49 frames already live in the array texture, so a sub-frame
  step changes a single uniform (`position`) — no decoding, no re-upload, no
  garbage.

## How split mode works

Split mode shows the two techniques on one map. Two maps that share a single
camera and an identical basemap — so they read as one global map — are stacked
and **each clipped with CSS `clip-path` to its own half of the divider**
(frame-by-frame to the left, smoothed to the right); a draggable handle moves the
seam. Because both render the same camera, the seam is invisible except in the
forecast data itself. Clipping *both* halves (rather than only the top) matters:
if the frame-by-frame map stayed full-screen under the smoothed one, it would
show through the smoothed layer's transparent (cleared / fading-out) pixels on
the right — filling in fade-outs so clouds only ever appeared to fade *in*.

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
