import type { Texture } from "@luma.gl/core";
import type { ShaderModule } from "@luma.gl/shadertools";

export type SampleColormapBlendProps = {
  dataTex: Texture;
  colormapTexture: Texture;
  /** Continuous playhead in [0, frameCount). */
  position: number;
  frameCount: number;
  /** Blend strategy code; see STRATEGY_CODE in strategies.ts. */
  strategy: number;
  rescaleMin: number;
  rescaleMax: number;
  colormapIndex: number;
  reversed: number;
  /** Soft coverage ramp in raw units: 0 → transparent, alphaRamp → opaque. */
  alphaRamp: number;
};

const M = "rasterBlend";

/**
 * Sample → (strategy) → colormap → soft-alpha, in one fragment-shader module.
 *
 * Every branch ends in the same `shade()` (rescale → colormap LUT → soft
 * coverage alpha, NaN → transparent), so the ONLY difference between strategies
 * is how they combine the two frames straddling the playhead. Branch codes (the
 * `strategy` uniform) must match STRATEGY_CODE in strategies.ts:
 *
 *   0 floor        Frame-by-frame: show frame floor(position). The discrete
 *                  reference; no interpolation.
 *   1 nearest      Show frame round(position). Like floor but rounded — a
 *                  no-interpolation baseline for the smoothed side.
 *   2 cross-fade   Colormap each frame, then premultiplied-alpha dissolve by t.
 *                  Simple, but a moving edge fades out in place while the new
 *                  edge fades in elsewhere → ghosting (both visible at once).
 *   3 value        mix(valueA, valueB, t) then colormap. One value ramps, so no
 *                  double image, but features grow/shrink in place, not move.
 *   4 optical-flow Estimate per-pixel motion from frame A's spatial gradients
 *                  and the A→B temporal difference (brightness constancy /
 *                  normal flow): flow = -It * grad(A) / (|grad(A)|^2 + eps).
 *                  Warp A forward by t*flow and B back by (1-t)*flow, then blend
 *                  — so edges TRANSLATE toward their next position, approximating
 *                  what a higher frame rate of advecting cloud would show.
 *                  Caveat: normal flow only captures motion across edges (the
 *                  aperture problem), so rotation/noise can warp imperfectly.
 */
export const SampleColormapBlend = {
  name: M,
  fs: `\
uniform ${M}Uniforms {
  float position;
  float frameCount;
  float rescaleMin;
  float rescaleMax;
  float reversed;
  float alphaRamp;
  int strategy;
  int colormapIndex;
} ${M};
`,
  inject: {
    "fs:#decl": `
precision highp sampler2DArray;
uniform sampler2DArray dataTex;
uniform sampler2DArray colormapTexture;

// raw sample (may be NaN at nodata)
float ${M}_raw(float layer, vec2 p) {
  return texture(dataTex, vec3(p, layer)).r;
}
// sample with NaN treated as 0 (clear), for value math / gradients / warps
float ${M}_val(float layer, vec2 p) {
  float v = ${M}_raw(layer, p);
  return isnan(v) ? 0.0 : v;
}
// rescale → colormap LUT → soft coverage alpha; NaN → fully transparent
vec4 ${M}_shade(float raw) {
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
      float fc = ${M}.frameCount;
      int strat = ${M}.strategy;
      vec2 uv = geometry.uv;
      vec4 outc;

      if (strat == 0) {                 // floor — frame-by-frame
        outc = ${M}_shade(${M}_raw(mod(floor(pos), fc), uv));
      } else if (strat == 1) {          // nearest — round
        outc = ${M}_shade(${M}_raw(mod(floor(pos + 0.5), fc), uv));
      } else {
        float idxA = floor(pos);
        float idxB = mod(idxA + 1.0, fc);
        float t = pos - idxA;

        if (strat == 2) {               // cross-fade (dissolve)
          vec4 sa = ${M}_shade(${M}_raw(idxA, uv));
          vec4 sb = ${M}_shade(${M}_raw(idxB, uv));
          float oa = mix(sa.a, sb.a, t);
          if (oa < 0.004) discard;
          vec3 rgb = mix(sa.rgb * sa.a, sb.rgb * sb.a, t) / oa;
          outc = vec4(rgb, oa);
        } else if (strat == 3) {        // value interpolation
          float v = mix(${M}_val(idxA, uv), ${M}_val(idxB, uv), t);
          outc = ${M}_shade(v);
        } else {                        // optical-flow warp
          vec2 texel = 1.0 / vec2(textureSize(dataTex, 0).xy);
          float aC = ${M}_val(idxA, uv);
          float aL = ${M}_val(idxA, uv - vec2(texel.x, 0.0));
          float aR = ${M}_val(idxA, uv + vec2(texel.x, 0.0));
          float aD = ${M}_val(idxA, uv - vec2(0.0, texel.y));
          float aU = ${M}_val(idxA, uv + vec2(0.0, texel.y));
          float bC = ${M}_val(idxB, uv);
          float Ix = (aR - aL) * 0.5;
          float Iy = (aU - aD) * 0.5;
          float It = bC - aC;
          vec2 flow = -It * vec2(Ix, Iy) / (Ix * Ix + Iy * Iy + 1e-4);
          float maxDisp = 16.0 * length(texel);   // clamp to ~16 texels
          float fl = length(flow);
          if (fl > maxDisp) flow *= maxDisp / fl;
          float wa = ${M}_val(idxA, uv - flow * t);
          float wb = ${M}_val(idxB, uv + flow * (1.0 - t));
          outc = ${M}_shade(mix(wa, wb, t));
        }
      }

      if (outc.a < 0.004) discard;
      color = outc;
    `,
  },
  uniformTypes: {
    position: "f32",
    frameCount: "f32",
    rescaleMin: "f32",
    rescaleMax: "f32",
    reversed: "f32",
    alphaRamp: "f32",
    strategy: "i32",
    colormapIndex: "i32",
  },
  getUniforms: (props: Partial<SampleColormapBlendProps>) => ({
    dataTex: props.dataTex,
    colormapTexture: props.colormapTexture,
    position: props.position ?? 0,
    frameCount: props.frameCount ?? 1,
    strategy: props.strategy ?? 0,
    rescaleMin: props.rescaleMin ?? 0,
    rescaleMax: props.rescaleMax ?? 1,
    reversed: props.reversed ?? 0,
    alphaRamp: props.alphaRamp ?? 1,
    colormapIndex: props.colormapIndex ?? 0,
  }),
} as const satisfies ShaderModule<SampleColormapBlendProps>;
