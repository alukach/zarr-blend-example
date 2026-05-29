import * as zarr from "zarrita";
import type { ViewStateChangeEvent } from "react-map-gl/maplibre";
import { strategyInfo, type SmoothStrategy } from "../hrrr/strategies.js";
import { MapPane, type ViewState } from "./MapPane.js";
import { SwipeHandle } from "./SwipeHandle.js";

export type SwipeMapProps = {
  arr: zarr.Array<"float32", zarr.Readable>;
  initTimeIdx: number;
  colormapImage: ImageData;
  position: number;
  strategy: SmoothStrategy;
  viewState: ViewState;
  onMove: (evt: ViewStateChangeEvent) => void;
  onViewportLoad: () => void;
  splitFraction: number;
  onSplitChange: (fraction: number) => void;
};

/**
 * Split / swipe mode. Two full-screen maps share one camera (linked via the
 * common `viewState` + `onMove`) and identical basemaps, so they read as one
 * global map. The bottom map shows the frame-by-frame (discrete) layer; the top
 * map shows the smoothed (blend) layer and is clipped with CSS `clip-path` to
 * reveal only the portion right of the divider — so the left half is
 * frame-by-frame and the right half is smoothed. A draggable handle moves the
 * seam.
 *
 * Why CSS clip rather than deck.gl's ClipExtension: the deck.gl-raster
 * ZarrLayer's custom shader pipeline doesn't expose geometry to ClipExtension's
 * per-pixel clip, so an in-shader clip discards every fragment. Clipping the map
 * element instead reuses the exact, proven single-map render path.
 */
export function SwipeMap({
  arr,
  initTimeIdx,
  colormapImage,
  position,
  strategy,
  viewState,
  onMove,
  onViewportLoad,
  splitFraction,
  onSplitChange,
}: SwipeMapProps) {
  const shared = {
    arr,
    initTimeIdx,
    colormapImage,
    position,
    viewState,
    onMove,
    onViewportLoad,
  };
  const info = strategyInfo(strategy);

  return (
    <div className="pane swipe-stage">
      {/* Frame-by-frame, clipped to the LEFT of the divider. Both layers are
          clipped to their own half so they never overlap — otherwise this
          full-screen layer shows through the smoothed layer's transparent
          (cleared / fading-out) pixels on the right, hiding fade-outs. */}
      <div
        className="swipe-layer"
        style={{ clipPath: `inset(0 ${(1 - splitFraction) * 100}% 0 0)` }}
      >
        <MapPane
          {...shared}
          strategy="floor"
          label="Frame-by-frame"
          sublabel="snaps to each hourly frame"
          badgeSide="left"
        />
      </div>

      {/* Smoothed, clipped to reveal only right of the divider. */}
      <div
        className="swipe-layer"
        style={{ clipPath: `inset(0 0 0 ${splitFraction * 100}%)` }}
      >
        <MapPane
          {...shared}
          strategy={strategy}
          label={`Smoothed · ${info.label}`}
          sublabel={info.description}
          badgeSide="right"
        />
      </div>

      <SwipeHandle fraction={splitFraction} onChange={onSplitChange} />
    </div>
  );
}
