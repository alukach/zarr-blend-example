/**
 * Blend strategies for the smoothed side. Each maps to a branch in the
 * `SampleColormapBlend` shader (see `sampleColormapBlend.ts`) keyed by
 * `STRATEGY_CODE`. This file is the single source of truth for the labels and
 * descriptions shown in the UI and documented in the README.
 */

/** User-selectable strategies for the smoothed side. */
export type SmoothStrategy = "optical-flow" | "cross-fade" | "value" | "nearest";

/** All layer strategies, incl. the fixed `floor` used by the frame-by-frame side. */
export type LayerStrategy = SmoothStrategy | "floor";

/** Shader branch codes (must match `sampleColormapBlend.ts`). */
export const STRATEGY_CODE: Record<LayerStrategy, number> = {
  floor: 0,
  nearest: 1,
  "cross-fade": 2,
  value: 3,
  "optical-flow": 4,
};

export type StrategyInfo = {
  id: SmoothStrategy;
  label: string;
  /** One-line description (shown in the UI sub-label + README). */
  description: string;
};

export const SMOOTH_STRATEGIES: StrategyInfo[] = [
  {
    id: "optical-flow",
    label: "Optical-flow warp",
    description:
      "estimates motion from image gradients and warps frames so edges translate to their next position",
  },
  {
    id: "cross-fade",
    label: "Cross-fade",
    description: "linear dissolve — the old frame fades out as the new fades in",
  },
  {
    id: "value",
    label: "Value interpolation",
    description: "interpolates the cloud-cover value, then colormaps; grows/shrinks in place",
  },
  {
    id: "nearest",
    label: "Nearest",
    description: "snaps to the closest frame in time — no interpolation",
  },
];

export const DEFAULT_STRATEGY: SmoothStrategy = "optical-flow";

export function strategyInfo(id: SmoothStrategy): StrategyInfo {
  return SMOOTH_STRATEGIES.find((s) => s.id === id) ?? SMOOTH_STRATEGIES[0]!;
}
