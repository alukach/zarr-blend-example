import type { ShaderModule } from "@luma.gl/shadertools";

/**
 * Discards fragments whose scalar value (`color.r`) falls outside
 * [filterMin, filterMax]. Runs after the sampler (raw zarr value in color.r)
 * and before LinearRescale. Ported verbatim from zarr-road-risk
 * `gpu/filter-range.ts` (itself from deck.gl-raster's ECMWF example).
 */
export type FilterRangeProps = {
  filterMin: number;
  filterMax: number;
};

const MODULE_NAME = "filterRange";

export const FilterRange = {
  name: MODULE_NAME,
  fs: `\
uniform ${MODULE_NAME}Uniforms {
  float filterMin;
  float filterMax;
} ${MODULE_NAME};
`,
  inject: {
    "fs:DECKGL_FILTER_COLOR": /* glsl */ `
      if (color.r < ${MODULE_NAME}.filterMin || color.r > ${MODULE_NAME}.filterMax) {
        discard;
      }
    `,
  },
  uniformTypes: {
    filterMin: "f32",
    filterMax: "f32",
  },
  getUniforms: (props: Partial<FilterRangeProps>) => ({
    filterMin: props.filterMin ?? Number.NEGATIVE_INFINITY,
    filterMax: props.filterMax ?? Number.POSITIVE_INFINITY,
  }),
} as const satisfies ShaderModule<FilterRangeProps>;
