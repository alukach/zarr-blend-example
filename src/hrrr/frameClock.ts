/**
 * Pure helpers for the shared animation clock.
 *
 * A single elapsed-time value drives both panes. `positionFromElapsed` maps
 * wall-clock time to a continuous playhead in [0, frameCount); both panes read
 * the same number, so they stay phase-locked. The frame-by-frame pane floors
 * it, the smoothed pane uses the fraction for a GPU cross-fade.
 */

/** Continuous playhead in [0, frameCount) advancing at `framesPerSec`. */
export function positionFromElapsed(
  elapsedMs: number,
  framesPerSec: number,
  frameCount: number,
): number {
  const pos = ((elapsedMs / 1000) * framesPerSec) % frameCount;
  return pos < 0 ? pos + frameCount : pos;
}

/** The two frames straddling `position` and the blend factor `t` between them. */
export function frameIndices(
  position: number,
  frameCount: number,
): { idxA: number; idxB: number; t: number } {
  const idxA = Math.floor(position) % frameCount;
  const idxB = (idxA + 1) % frameCount;
  return { idxA, idxB, t: position - Math.floor(position) };
}
