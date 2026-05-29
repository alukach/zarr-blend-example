import { ZarrLayer } from "@developmentseed/deck.gl-zarr";
import type { Texture } from "@luma.gl/core";
import * as zarr from "zarrita";
import { getTileData, type HrrrTileData } from "./getTileData.js";
import { HRRR_GEOZARR_ATTRS, HRRR_LEAD_TIME_COUNT } from "./metadata.js";
import { makeRenderTile } from "./renderTile.js";
import { buildSelection } from "./selection.js";
import type { LayerStrategy } from "./strategies.js";

export type BuildZarrLayerOpts = {
  id: string;
  arr: zarr.Array<"float32", zarr.Readable>;
  initTimeIdx: number;
  colormapTexture: Texture;
  strategy: LayerStrategy;
  /** Shared continuous playhead in [0, HRRR_LEAD_TIME_COUNT). */
  position: number;
  onViewportLoad?: () => void;
};

/**
 * Build one HRRR `ZarrLayer` for a given blend strategy. Snapping strategies
 * (`floor`/`nearest`) only need to re-render when the integer frame changes;
 * interpolating strategies re-render every animation tick.
 */
export function buildZarrLayer(o: BuildZarrLayerOpts) {
  const snaps = o.strategy === "floor" || o.strategy === "nearest";
  const frame =
    o.strategy === "nearest"
      ? Math.round(o.position) % HRRR_LEAD_TIME_COUNT
      : Math.floor(o.position) % HRRR_LEAD_TIME_COUNT;
  const renderTrigger = snaps ? frame : o.position;

  const props: Record<string, unknown> = {
    id: o.id,
    node: o.arr,
    metadata: HRRR_GEOZARR_ATTRS,
    selection: buildSelection(o.initTimeIdx),
    getTileData,
    renderTile: makeRenderTile({
      strategy: o.strategy,
      position: o.position,
      colormapTexture: o.colormapTexture,
    }),
    // source.coop supports HTTP/2 multiplexing.
    maxRequests: 20,
    maxCacheSize: 10,
    opacity: 0.9,
    onViewportLoad: o.onViewportLoad,
    updateTriggers: {
      renderTile: [renderTrigger, o.strategy],
    },
  };

  return new ZarrLayer<zarr.Readable, "float32", HrrrTileData>(props as never);
}
