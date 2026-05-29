# Playback Controls + Split Mode — Design

Date: 2026-05-29

## Goal

Extend the HRRR blend demo with:

1. **Play/pause + scrubber** — pause the animation, drag a timeline to any
   forecast hour, see the current hour.
2. **Loading status** — a visible indicator while forecast data is fetching
   (the multi-tens-of-MB chunk load currently shows a blank map).
3. **Two view modes**, switchable:
   - **Side-by-side** (current) — two maps; left frame-by-frame, right smoothed.
   - **Split / swipe** (new) — one map; a draggable vertical divider reveals the
     frame-by-frame layer on the left and the smoothed layer on the right, both
     over the same camera. Mirrors developmentseed/deck.gl-raster's
     `vermont-cog-comparison`.

## Architecture

`App` owns shared state for both modes:

```
App
├─ mode: 'side-by-side' | 'split'
├─ playing: boolean                 (play/pause)
├─ position ∈ [0, 49)               (from useFrameClock; pausable + seekable)
├─ splitFraction ∈ [0.05, 0.95]     (swipe divider, split mode only)
├─ viewState                        (shared camera, both modes)
├─ loading: boolean                 (until first tiles render)
├─ arr, colormapImage, error        (existing data boot)
│
├─ mode === 'side-by-side' → two <MapPane> (existing), linked camera
└─ mode === 'split'        → one <SwipeMap> (new)
Controls (bottom bar): play/pause · scrubber · "+Nh" · mode toggle
```

### Pausable, seekable clock

Replace the always-on rAF loop with a `useFrameClock({ playing, framesPerSec,
frameCount })` hook returning `{ position, seek }`:

- A `positionRef` holds the continuous playhead. While `playing`, a rAF loop
  advances it by `dt * framesPerSec` each frame and `setState`s for render.
  While paused, the loop is torn down — no redraws, position frozen.
- `seek(p)` sets the ref + state directly (scrubber drag, pause-and-inspect).
  Playback resumes from wherever it was seeked.

Both modes read the same `position`, so panes/layers stay phase-locked.

### Split / swipe mode (`SwipeMap`)

One `react-map-gl` `<Map>` + one interleaved `<DeckGlOverlay>` holding **two**
`ZarrLayer`s — the discrete (`makeDiscreteRenderTile`) and blend
(`makeBlendRenderTile`) pipelines we already have — distinguished by a clip:

```ts
extensions: [new ClipExtension()],
clipBounds,            // left:  [0, 0, splitX, 512]   right: [splitX, 0, 512, 512]
clipByInstance: false, // per-pixel clip → sharp edge at the divider
```

`splitX` is the divider in deck.gl common space, derived from the screen-space
fraction exactly as vermont does:

```ts
const splitPx = viewport.width * splitFraction;
const [lng, lat] = viewport.unproject([splitPx, 0]);
const splitX = viewport.projectPosition([lng, lat])[0];
```

The viewport is a `WebMercatorViewport` rebuilt from the current `viewState` +
the measured container size. Camera rotation/pitch are locked (`dragRotate=false`,
`maxPitch=0`) so the vertical clip stays aligned with the on-screen handle.

A ported `SwipeHandle` (draggable, pointer-events, rAF-coalesced) renders the
divider and updates `splitFraction`.

> Both `ZarrLayer`s share one map/device, so the colormap texture and the loaded
> 49-frame array texture are created once and reused by both clipped layers.

### Loading status

Each map passes `onViewportLoad` from its `ZarrLayer` up to `App`. `loading`
starts `true`, flips `false` on the first viewport-complete, and re-arms when the
data selection changes (init time). A small badge ("Loading forecast data…")
shows while `loading`. The full-screen boot message stays for the initial
metadata/colormap load.

### Controls

A single bottom-center bar:
`[▶/⏸]  [──────●── scrubber 0..48]  [+Nh]` and a mode toggle
(`Side by side | Split`). Scrubber drag calls `seek`; its value tracks
`position`. The hour readout is `+${Math.floor(position)}h`.

## Components

- New: `src/hooks/useFrameClock.ts`, `src/components/SwipeMap.tsx`,
  `src/components/SwipeHandle.tsx` (ported), `src/components/Controls.tsx`.
- Modify: `src/App.tsx` (mode/playing/split/loading state, clock hook, layout),
  `src/components/MapPane.tsx` (accept `playing` is not needed — clock lives in
  App; add `onViewportLoad` passthrough), `src/App.css` (controls, badge, swipe).
- Dependency: add `@deck.gl/extensions` (for `ClipExtension`).

## Risk

`ClipExtension` must propagate through `ZarrLayer` to its raster sublayers
(vermont proves it for the sibling `COGLayer`). Verified visually in the headless
smoke test: left/right halves must show distinct stepping vs. smoothed behavior
with a sharp seam at the handle. If extensions don't forward, fall back to
`_subLayerProps`.

## Out of scope (YAGNI)

No speed control, no per-side variable picker, no bearing/pitch in split mode.
