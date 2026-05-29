import type { JSX } from "react";
import { SMOOTH_STRATEGIES, type SmoothStrategy } from "../hrrr/strategies.js";

export type ViewMode = "side-by-side" | "split";

/** Playback speed multipliers (× the base frame rate). */
export const SPEEDS = [0.25, 0.5, 1, 2, 4] as const;

export type ControlsProps = {
  playing: boolean;
  onPlayPause: () => void;
  /** Continuous playhead in [0, frameCount). */
  position: number;
  frameCount: number;
  /** Seek to a frame (scrubber drag). */
  onSeek: (position: number) => void;
  /** Playback speed multiplier; one of SPEEDS. */
  speed: number;
  onSpeedChange: (speed: number) => void;
  /** Blend strategy for the smoothed side. */
  strategy: SmoothStrategy;
  onStrategyChange: (s: SmoothStrategy) => void;
  mode: ViewMode;
  onModeChange: (mode: ViewMode) => void;
};

/** Bottom bar: play/pause · scrubber · +Nh · speed · strategy · view mode. */
export function Controls({
  playing,
  onPlayPause,
  position,
  frameCount,
  onSeek,
  speed,
  onSpeedChange,
  strategy,
  onStrategyChange,
  mode,
  onModeChange,
}: ControlsProps): JSX.Element {
  const hour = Math.floor(position);
  const speedIdx = SPEEDS.indexOf(speed as (typeof SPEEDS)[number]);
  const idx = speedIdx < 0 ? SPEEDS.indexOf(1) : speedIdx;
  const fmtSpeed = (s: number) => (Number.isInteger(s) ? `${s}×` : `${s}×`);

  return (
    <div className="controls">
      <button
        type="button"
        className="ctrl-btn"
        onClick={onPlayPause}
        aria-label={playing ? "Pause" : "Play"}
        title={playing ? "Pause" : "Play"}
      >
        {playing ? "⏸" : "▶"}
      </button>

      <input
        type="range"
        className="ctrl-scrubber"
        min={0}
        max={frameCount - 1}
        step={0.01}
        value={position}
        onChange={(e) => onSeek(Number(e.target.value))}
        aria-label="Forecast hour"
      />

      <span className="ctrl-readout">+{hour}h</span>

      <div className="ctrl-speed" role="group" aria-label="Playback speed">
        <button
          type="button"
          className="ctrl-btn ctrl-btn-sm"
          onClick={() => onSpeedChange(SPEEDS[Math.max(0, idx - 1)]!)}
          disabled={idx === 0}
          aria-label="Slower"
          title="Slower"
        >
          −
        </button>
        <span className="ctrl-speed-readout">{fmtSpeed(SPEEDS[idx]!)}</span>
        <button
          type="button"
          className="ctrl-btn ctrl-btn-sm"
          onClick={() => onSpeedChange(SPEEDS[Math.min(SPEEDS.length - 1, idx + 1)]!)}
          disabled={idx === SPEEDS.length - 1}
          aria-label="Faster"
          title="Faster"
        >
          +
        </button>
      </div>

      <label className="ctrl-strategy">
        <span className="ctrl-strategy-label">Smoothing</span>
        <select
          value={strategy}
          onChange={(e) => onStrategyChange(e.target.value as SmoothStrategy)}
          aria-label="Smoothing strategy"
          title="Blend strategy for the smoothed side"
        >
          {SMOOTH_STRATEGIES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </label>

      <div className="ctrl-modes" role="group" aria-label="View mode">
        <button
          type="button"
          className={`ctrl-seg ${mode === "side-by-side" ? "is-active" : ""}`}
          onClick={() => onModeChange("side-by-side")}
        >
          Side by side
        </button>
        <button
          type="button"
          className={`ctrl-seg ${mode === "split" ? "is-active" : ""}`}
          onClick={() => onModeChange("split")}
        >
          Split
        </button>
      </div>
    </div>
  );
}
