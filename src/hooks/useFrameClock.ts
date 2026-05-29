import { useCallback, useEffect, useRef, useState } from "react";

export type FrameClock = {
  /** Continuous playhead in [0, frameCount). */
  position: number;
  /** Jump the playhead (scrubber drag / pause-and-inspect). Wraps into range. */
  seek: (position: number) => void;
};

/**
 * A pausable, seekable animation clock shared by both view modes.
 *
 * While `playing`, a requestAnimationFrame loop advances the playhead by
 * `dt * framesPerSec` each frame and re-renders. While paused, the loop is torn
 * down — no redraws, the playhead is frozen. `seek` sets it directly and
 * playback resumes from wherever it was left.
 */
export function useFrameClock(opts: {
  playing: boolean;
  framesPerSec: number;
  frameCount: number;
}): FrameClock {
  const { playing, framesPerSec, frameCount } = opts;
  const [position, setPosition] = useState(0);
  const posRef = useRef(0);

  const wrap = useCallback(
    (p: number) => ((p % frameCount) + frameCount) % frameCount,
    [frameCount],
  );

  const seek = useCallback(
    (p: number) => {
      posRef.current = wrap(p);
      setPosition(posRef.current);
    },
    [wrap],
  );

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      posRef.current = wrap(posRef.current + dt * framesPerSec);
      setPosition(posRef.current);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing, framesPerSec, wrap]);

  return { position, seek };
}
