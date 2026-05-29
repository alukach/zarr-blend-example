import * as zarr from "zarrita";
import type { ViewStateChangeEvent } from "react-map-gl/maplibre";
import { MapPane, type ViewState } from "./MapPane.js";
import { SwipeHandle } from "./SwipeHandle.js";

export type SwipeMapProps = {
  arr: zarr.Array<"float32", zarr.Readable>;
  initTimeIdx: number;
  colormapImage: ImageData;
  position: number;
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

  return (
    <div className="pane swipe-stage">
      {/* Bottom layer: frame-by-frame, visible on the left of the divider. */}
      <div className="swipe-layer">
        <MapPane
          {...shared}
          mode="discrete"
          label="Frame-by-frame"
          sublabel="snaps to each hourly frame"
          badgeSide="left"
        />
      </div>

      {/* Top layer: smoothed, clipped to reveal only right of the divider. */}
      <div
        className="swipe-layer"
        style={{ clipPath: `inset(0 0 0 ${splitFraction * 100}%)` }}
      >
        <MapPane
          {...shared}
          mode="blend"
          label="Smoothed"
          sublabel="GPU cross-fade between frames"
          badgeSide="right"
        />
      </div>

      <SwipeHandle fraction={splitFraction} onChange={onSplitChange} />
    </div>
  );
}
