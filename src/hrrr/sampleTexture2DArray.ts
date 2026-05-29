import type { Texture } from "@luma.gl/core";
import type { ShaderModule } from "@luma.gl/shadertools";

export type SampleTexture2DArrayProps = {
  dataTex: Texture;
  layerIndex: number;
};

const MODULE_NAME = "sampleTexture2DArray";

/**
 * Frame-by-frame sampler: reads ONE integer layer of the 2d-array texture at
 * `(uv, layerIndex)` and writes the raw scalar to color.rgb. Stepping the
 * animation means bumping `layerIndex` to the next whole frame — the output
 * jumps discretely. Ported from zarr-road-risk `gpu/sample-texture-2d-array.ts`.
 */
export const SampleTexture2DArray = {
  name: MODULE_NAME,
  fs: `\
uniform ${MODULE_NAME}Uniforms {
  float layerIndex;
} ${MODULE_NAME};
`,
  inject: {
    "fs:#decl": `
precision highp sampler2DArray;
uniform sampler2DArray dataTex;
`,
    "fs:DECKGL_FILTER_COLOR": /* glsl */ `
      float v = texture(dataTex, vec3(geometry.uv, ${MODULE_NAME}.layerIndex)).r;
      if (isnan(v)) discard;
      color = vec4(v, v, v, 1.0);
    `,
  },
  uniformTypes: {
    layerIndex: "f32",
  },
  getUniforms: (props: Partial<SampleTexture2DArrayProps>) => ({
    layerIndex: props.layerIndex ?? 0,
    dataTex: props.dataTex,
  }),
} as const satisfies ShaderModule<SampleTexture2DArrayProps>;
