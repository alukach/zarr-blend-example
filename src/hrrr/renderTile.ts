import type { RenderTileResult } from "@developmentseed/deck.gl-raster";
import type { Texture } from "@luma.gl/core";
import { FIELD, HRRR_LEAD_TIME_COUNT } from "./metadata.js";
import { SampleColormapBlend } from "./sampleColormapBlend.js";
import { STRATEGY_CODE, type LayerStrategy } from "./strategies.js";
import type { HrrrTileData } from "./getTileData.js";

/**
 * Render-tile factory: every strategy uses the same SampleColormapBlend module,
 * differing only in the `strategy` branch code. `floor` is the frame-by-frame
 * reference; the rest are the smoothed-side options.
 */
export function makeRenderTile(args: {
  strategy: LayerStrategy;
  position: number;
  colormapTexture: Texture;
}) {
  return function renderTile(data: HrrrTileData): RenderTileResult {
    return {
      renderPipeline: [
        {
          module: SampleColormapBlend,
          props: {
            dataTex: data.texture,
            colormapTexture: args.colormapTexture,
            position: args.position,
            frameCount: HRRR_LEAD_TIME_COUNT,
            strategy: STRATEGY_CODE[args.strategy],
            rescaleMin: FIELD.rescaleMin,
            rescaleMax: FIELD.rescaleMax,
            colormapIndex: FIELD.colormapIndex,
            reversed: FIELD.reversed ? 1 : 0,
            alphaRamp: FIELD.alphaRamp,
          },
        },
      ],
    };
  };
}
