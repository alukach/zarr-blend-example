import type { RenderTileResult } from "@developmentseed/deck.gl-raster";
import {
  Colormap,
  LinearRescale,
} from "@developmentseed/deck.gl-raster/gpu-modules";
import type { Texture } from "@luma.gl/core";
import { FilterRange } from "./filterRange.js";
import { SampleTexture2DArray } from "./sampleTexture2DArray.js";
import { SampleTexture2DArrayBlend } from "./sampleTexture2DArrayBlend.js";
import { FIELD } from "./metadata.js";
import type { HrrrTileData } from "./getTileData.js";

// Discard pixels at/below the field's "dead value" (clear sky). FilterRange is
// inclusive on the bound, so nudge by epsilon to drop the threshold itself.
const FILTER_MIN = FIELD.hideAtOrBelow + 1e-7;

const TAIL_MODULES = (colormapTexture: Texture) => [
  {
    module: FilterRange,
    props: { filterMin: FILTER_MIN, filterMax: Number.POSITIVE_INFINITY },
  },
  {
    module: LinearRescale,
    props: { rescaleMin: FIELD.rescaleMin, rescaleMax: FIELD.rescaleMax },
  },
  {
    module: Colormap,
    props: {
      colormapTexture,
      colormapIndex: FIELD.colormapIndex,
      reversed: FIELD.reversed,
    },
  },
];

/** Frame-by-frame pipeline: sample one integer layer, then rescale + colormap. */
export function makeDiscreteRenderTile(args: {
  layerIndex: number;
  colormapTexture: Texture;
}) {
  return function renderTile(data: HrrrTileData): RenderTileResult {
    return {
      renderPipeline: [
        {
          module: SampleTexture2DArray,
          props: { dataTex: data.texture, layerIndex: args.layerIndex },
        },
        ...TAIL_MODULES(args.colormapTexture),
      ],
    };
  };
}

/** Smoothed pipeline: GPU mix() between the two layers straddling `position`. */
export function makeBlendRenderTile(args: {
  position: number;
  frameCount: number;
  colormapTexture: Texture;
}) {
  return function renderTile(data: HrrrTileData): RenderTileResult {
    return {
      renderPipeline: [
        {
          module: SampleTexture2DArrayBlend,
          props: {
            dataTex: data.texture,
            position: args.position,
            frameCount: args.frameCount,
          },
        },
        ...TAIL_MODULES(args.colormapTexture),
      ],
    };
  };
}
