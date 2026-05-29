import type { RenderTileResult } from "@developmentseed/deck.gl-raster";
import type { Texture } from "@luma.gl/core";
import { FIELD, HRRR_LEAD_TIME_COUNT } from "./metadata.js";
import { SampleColormapBlend } from "./sampleColormapBlend.js";
import type { HrrrTileData } from "./getTileData.js";

/** Shared colormap/alpha props for the SampleColormapBlend module. */
function shadeProps(colormapTexture: Texture) {
  return {
    colormapTexture,
    frameCount: HRRR_LEAD_TIME_COUNT,
    rescaleMin: FIELD.rescaleMin,
    rescaleMax: FIELD.rescaleMax,
    colormapIndex: FIELD.colormapIndex,
    reversed: FIELD.reversed ? 1 : 0,
    alphaRamp: FIELD.alphaRamp,
  };
}

/** Frame-by-frame pipeline: snap to floor(position), soft-alpha colormap. */
export function makeDiscreteRenderTile(args: {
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
            position: args.position,
            blend: 0,
            ...shadeProps(args.colormapTexture),
          },
        },
      ],
    };
  };
}

/** Smoothed pipeline: cross-fade colormapped frames straddling `position`. */
export function makeBlendRenderTile(args: {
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
            position: args.position,
            blend: 1,
            ...shadeProps(args.colormapTexture),
          },
        },
      ],
    };
  };
}
