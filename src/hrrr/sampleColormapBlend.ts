import type { Texture } from "@luma.gl/core";
import type { ShaderModule } from "@luma.gl/shadertools";

export type SampleColormapBlendProps = {
  dataTex: Texture;
  colormapTexture: Texture;
  /** Continuous playhead in [0, frameCount). */
  position: number;
  frameCount: number;
  /** 1 = interpolate between two frames; 0 = snap to floor(position). */
  blend: number;
  rescaleMin: number;
  rescaleMax: number;
  colormapIndex: number;
  reversed: number;
  /**
   * Soft coverage ramp, in raw data units. Values from 0..alphaRamp fade in
   * via alpha (0 = transparent); at/above alphaRamp the pixel is fully opaque.
   */
  alphaRamp: number;
};

const M = "rasterBlend";

/**
 * Sample → rescale → colormap → soft-alpha → cross-fade, all in one module.
 *
 * Why this exists (and replaces the sampler + LinearRescale + Colormap +
 * FilterRange chain): the stock pipeline mixes the two frames' *raw values*
 * and then colormaps. Cloud cover has sharp 0↔high edges that jump position
 * between frames, so the mix synthesizes intermediate low values — which the
 * `Blues` LUT renders near-white — and the hard `FilterRange` cutoff at 0 makes
 * that thin fringe pop on/off every transition (the "jerky white edges").
 *
 * Instead we colormap each frame *first*, then cross-fade the two RGBA results,
 * and derive alpha from a soft coverage ramp (`smoothstep(0, alphaRamp, value)`)
 * rather than a hard cut. So: no synthesized white values, edges fade through
 * transparency instead of popping, and NaN nodata is treated as fully
 * transparent (fading in/out gracefully). With `blend = 0` it shows a single
 * frame (frame-by-frame) using the identical alpha/colormap treatment, so the
 * only difference between the two modes is the temporal interpolation.
 */
export const SampleColormapBlend = {
  name: M,
  fs: `\
uniform ${M}Uniforms {
  float position;
  float frameCount;
  float blend;
  float rescaleMin;
  float rescaleMax;
  float reversed;
  float alphaRamp;
  int colormapIndex;
} ${M};
`,
  inject: {
    "fs:#decl": `
precision highp sampler2DArray;
uniform sampler2DArray dataTex;
uniform sampler2DArray colormapTexture;

vec4 ${M}_shade(float raw) {
  // returns (rgb, coverageAlpha); NaN -> fully transparent
  float valid = float(!isnan(raw));
  float v = isnan(raw) ? 0.0 : raw;
  float span = max(${M}.rescaleMax - ${M}.rescaleMin, 1e-6);
  float r = clamp((v - ${M}.rescaleMin) / span, 0.0, 1.0);
  float idx = mix(r, 1.0 - r, ${M}.reversed);
  vec3 rgb = texture(colormapTexture, vec3(idx, 0.5, float(${M}.colormapIndex))).rgb;
  float a = valid * smoothstep(0.0, ${M}.alphaRamp, v);
  return vec4(rgb, a);
}
`,
    "fs:DECKGL_FILTER_COLOR": /* glsl */ `
      float pos = ${M}.position;
      float idxA = floor(pos);
      float idxB = ${M}.blend > 0.5 ? mod(idxA + 1.0, ${M}.frameCount) : idxA;
      float t = ${M}.blend > 0.5 ? (pos - idxA) : 0.0;

      vec4 sa = ${M}_shade(texture(dataTex, vec3(geometry.uv, idxA)).r);
      vec4 sb = ${M}_shade(texture(dataTex, vec3(geometry.uv, idxB)).r);

      float outA = mix(sa.a, sb.a, t);
      if (outA < 0.004) discard;
      // premultiplied cross-fade, then un-premultiply for deck's non-premult blend
      vec3 outRGB = mix(sa.rgb * sa.a, sb.rgb * sb.a, t) / outA;
      color = vec4(outRGB, outA);
    `,
  },
  uniformTypes: {
    position: "f32",
    frameCount: "f32",
    blend: "f32",
    rescaleMin: "f32",
    rescaleMax: "f32",
    reversed: "f32",
    alphaRamp: "f32",
    colormapIndex: "i32",
  },
  getUniforms: (props: Partial<SampleColormapBlendProps>) => ({
    dataTex: props.dataTex,
    colormapTexture: props.colormapTexture,
    position: props.position ?? 0,
    frameCount: props.frameCount ?? 1,
    blend: props.blend ?? 0,
    rescaleMin: props.rescaleMin ?? 0,
    rescaleMax: props.rescaleMax ?? 1,
    reversed: props.reversed ?? 0,
    alphaRamp: props.alphaRamp ?? 1,
    colormapIndex: props.colormapIndex ?? 0,
  }),
} as const satisfies ShaderModule<SampleColormapBlendProps>;
