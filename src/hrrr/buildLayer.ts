import { ZarrLayer } from "@developmentseed/deck.gl-zarr";
import type { Texture } from "@luma.gl/core";
import * as zarr from "zarrita";
import { getTileData, type HrrrTileData } from "./getTileData.js";
import { HRRR_GEOZARR_ATTRS, HRRR_LEAD_TIME_COUNT } from "./metadata.js";
import { makeBlendRenderTile, makeDiscreteRenderTile } from "./renderTile.js";
import { buildSelection } from "./selection.js";

export type Mode = "discrete" | "blend";

export type BuildZarrLayerOpts = {
  id: string;
  arr: zarr.Array<"float32", zarr.Readable>;
  initTimeIdx: number;
  colormapTexture: Texture;
  mode: Mode;
  /** Shared continuous playhead in [0, HRRR_LEAD_TIME_COUNT). */
  position: number;
  onViewportLoad?: () => void;
};

/**
 * Build one HRRR `ZarrLayer`. Discrete mode snaps to an integer frame; blend
 * mode feeds the fractional playhead to the GPU mix().
 */
export function buildZarrLayer(o: BuildZarrLayerOpts) {
  const layerIndex = Math.floor(o.position) % HRRR_LEAD_TIME_COUNT;
  const renderTile =
    o.mode === "discrete"
      ? makeDiscreteRenderTile({ layerIndex, colormapTexture: o.colormapTexture })
      : makeBlendRenderTile({
          position: o.position,
          frameCount: HRRR_LEAD_TIME_COUNT,
          colormapTexture: o.colormapTexture,
        });

  const props: Record<string, unknown> = {
    id: o.id,
    node: o.arr,
    metadata: HRRR_GEOZARR_ATTRS,
    selection: buildSelection(o.initTimeIdx),
    getTileData,
    renderTile,
    // source.coop supports HTTP/2 multiplexing.
    maxRequests: 20,
    maxCacheSize: 10,
    opacity: 0.9,
    onViewportLoad: o.onViewportLoad,
    updateTriggers: {
      renderTile: o.mode === "discrete" ? [layerIndex] : [o.position],
    },
  };

  return new ZarrLayer<zarr.Readable, "float32", HrrrTileData>(props as never);
}
