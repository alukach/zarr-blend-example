import type { JSX } from "react";

export type ViewMode = "side-by-side" | "split";

export type ControlsProps = {
  playing: boolean;
  onPlayPause: () => void;
  /** Continuous playhead in [0, frameCount). */
  position: number;
  frameCount: number;
  /** Seek to a frame (scrubber drag). */
  onSeek: (position: number) => void;
  mode: ViewMode;
  onModeChange: (mode: ViewMode) => void;
};

/** Bottom-center bar: play/pause · timeline scrubber · hour readout · mode toggle. */
export function Controls({
  playing,
  onPlayPause,
  position,
  frameCount,
  onSeek,
  mode,
  onModeChange,
}: ControlsProps): JSX.Element {
  const hour = Math.floor(position);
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
