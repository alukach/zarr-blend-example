import type { Texture } from "@luma.gl/core";
import type { ShaderModule } from "@luma.gl/shadertools";

export type SampleTexture2DArrayBlendProps = {
  dataTex: Texture;
  /** Continuous playhead in [0, frameCount). The fraction drives the blend. */
  position: number;
  frameCount: number;
};

const MODULE_NAME = "sampleTexture2DArrayBlend";

/**
 * Smoothing sampler: the firesmoke technique, applied to a 2d-array texture.
 *
 * Instead of snapping to one layer, it samples the two layers straddling the
 * fractional `position` and linearly interpolates per pixel on the GPU:
 *
 *     v = mix(layer[floor(pos)], layer[floor(pos)+1], fract(pos))
 *
 * This is exactly `mix(pm25A, pm25B, tMix)` from alukach/firesmoke
 * `Pm25Layer`, except both samples come from depth slices of one array texture
 * (all 49 frames already resident on the GPU) rather than two separate
 * bitmaps. Because `position` advances continuously every animation frame, the
 * cross-fade is smooth rather than stepped.
 */
export const SampleTexture2DArrayBlend = {
  name: MODULE_NAME,
  fs: `\
uniform ${MODULE_NAME}Uniforms {
  float position;
  float frameCount;
} ${MODULE_NAME};
`,
  inject: {
    "fs:#decl": `
precision highp sampler2DArray;
uniform sampler2DArray dataTex;
`,
    "fs:DECKGL_FILTER_COLOR": /* glsl */ `
      float pos = ${MODULE_NAME}.position;
      float idxA = floor(pos);
      float idxB = mod(idxA + 1.0, ${MODULE_NAME}.frameCount);
      float t = pos - idxA;
      float a = texture(dataTex, vec3(geometry.uv, idxA)).r;
      float b = texture(dataTex, vec3(geometry.uv, idxB)).r;
      if (isnan(a) || isnan(b)) discard;
      float v = mix(a, b, t);
      color = vec4(v, v, v, 1.0);
    `,
  },
  uniformTypes: {
    position: "f32",
    frameCount: "f32",
  },
  getUniforms: (props: Partial<SampleTexture2DArrayBlendProps>) => ({
    position: props.position ?? 0,
    frameCount: props.frameCount ?? 1,
    dataTex: props.dataTex,
  }),
} as const satisfies ShaderModule<SampleTexture2DArrayBlendProps>;
