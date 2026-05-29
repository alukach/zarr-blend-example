import { decodeColormapSprite } from "@developmentseed/deck.gl-raster/gpu-modules";
import colormapsPngUrl from "@developmentseed/deck.gl-raster/gpu-modules/colormaps.png";
import { useCallback, useEffect, useState } from "react";
import type { ViewStateChangeEvent } from "react-map-gl/maplibre";
import * as zarr from "zarrita";
import { Controls, type ViewMode } from "./components/Controls.js";
import { MapPane, type ViewState } from "./components/MapPane.js";
import { SwipeMap } from "./components/SwipeMap.js";
import { useFrameClock } from "./hooks/useFrameClock.js";
import {
  FIELD_NAME,
  HRRR_LEAD_TIME_COUNT,
  initTimeIdxFromDate,
  ZARR_URL,
} from "./hrrr/metadata.js";
import {
  DEFAULT_STRATEGY,
  strategyInfo,
  type SmoothStrategy,
} from "./hrrr/strategies.js";

/** Base forecast frames per second at 1× speed (× the speed multiplier). */
const BASE_FRAMES_PER_SEC = 4;

/** Pin a recent, complete forecast init_time. */
const DEFAULT_INIT_DATE = new Date("2026-05-15T00:00:00Z");

const INITIAL_VIEW: ViewState = {
  longitude: -96,
  latitude: 39,
  zoom: 3.4,
  bearing: 0,
  pitch: 0,
};

/** View mode is held in the `?mode=` query param; defaults to split. */
function readModeFromUrl(): ViewMode {
  if (typeof window === "undefined") return "split";
  const m = new URLSearchParams(window.location.search).get("mode");
  return m === "side-by-side" || m === "split" ? m : "split";
}

export default function App() {
  const [arr, setArr] = useState<zarr.Array<
    "float32",
    zarr.Readable
  > | null>(null);
  const [initTimeIdx, setInitTimeIdx] = useState(0);
  const [colormapImage, setColormapImage] = useState<ImageData | null>(null);
  const [viewState, setViewState] = useState<ViewState>(INITIAL_VIEW);
  const [error, setError] = useState<string | null>(null);

  const [mode, setMode] = useState<ViewMode>(readModeFromUrl);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [strategy, setStrategy] = useState<SmoothStrategy>(DEFAULT_STRATEGY);
  const [splitFraction, setSplitFraction] = useState(0.5);
  const [dataLoading, setDataLoading] = useState(true);

  const { position, seek } = useFrameClock({
    playing,
    framesPerSec: BASE_FRAMES_PER_SEC * speed,
    frameCount: HRRR_LEAD_TIME_COUNT,
  });

  // --- Load the colormap sprite once (device-agnostic ImageData). ---
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const resp = await fetch(colormapsPngUrl);
      const bytes = await resp.arrayBuffer();
      const image = await decodeColormapSprite(bytes);
      if (!cancelled) setColormapImage(image);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // --- Open the single HRRR variable array (metadata-only, cheap). ---
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const store = await zarr.withConsolidatedMetadata(
          new zarr.FetchStore(ZARR_URL),
          { format: "v3" },
        );
        const root = await zarr.open.v3(store, { kind: "group" });
        const opened = await zarr.open.v3(root.resolve(FIELD_NAME), {
          kind: "array",
        });
        if (!opened.is("float32")) {
          throw new Error(`Expected ${FIELD_NAME} float32, got ${opened.dtype}`);
        }
        if (cancelled) return;
        const maxIdx = opened.shape[0]! - 1;
        setInitTimeIdx(initTimeIdxFromDate(DEFAULT_INIT_DATE, maxIdx));
        setArr(opened);
      } catch (err) {
        if (!cancelled) setError(String(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Re-arm the loading badge whenever the data selection changes; the maps'
  // onViewportLoad clears it once tiles for the current view have rendered.
  useEffect(() => {
    setDataLoading(true);
  }, [initTimeIdx]);

  const handleViewportLoad = useCallback(() => setDataLoading(false), []);

  // Reflect the current view mode in the URL (`?mode=`), including on first load.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("mode") !== mode) {
      url.searchParams.set("mode", mode);
      window.history.replaceState(null, "", url);
    }
  }, [mode]);

  // --- Linked camera: whichever map moves writes the shared view state.
  // Programmatic prop updates on the partner map do not re-fire onMove. ---
  const handleMove = useCallback((evt: ViewStateChangeEvent) => {
    const { longitude, latitude, zoom, bearing, pitch } = evt.viewState;
    setViewState({ longitude, latitude, zoom, bearing, pitch });
  }, []);

  const ready = arr && colormapImage;

  return (
    <div className="app">
      {ready ? (
        <>
          <div className="stage">
            {mode === "side-by-side" ? (
              <>
                <div className="pane-slot">
                  <MapPane
                    arr={arr}
                    initTimeIdx={initTimeIdx}
                    colormapImage={colormapImage}
                    strategy="floor"
                    position={position}
                    viewState={viewState}
                    onMove={handleMove}
                    onViewportLoad={handleViewportLoad}
                    label="Frame-by-frame"
                    sublabel="snaps to each hourly forecast frame"
                    badgeSide="left"
                  />
                </div>
                <div className="divider" />
                <div className="pane-slot">
                  <MapPane
                    arr={arr}
                    initTimeIdx={initTimeIdx}
                    colormapImage={colormapImage}
                    strategy={strategy}
                    position={position}
                    viewState={viewState}
                    onMove={handleMove}
                    onViewportLoad={handleViewportLoad}
                    label={`Smoothed · ${strategyInfo(strategy).label}`}
                    sublabel={strategyInfo(strategy).description}
                    badgeSide="right"
                  />
                </div>
              </>
            ) : (
              <SwipeMap
                arr={arr}
                initTimeIdx={initTimeIdx}
                colormapImage={colormapImage}
                position={position}
                strategy={strategy}
                viewState={viewState}
                onMove={handleMove}
                onViewportLoad={handleViewportLoad}
                splitFraction={splitFraction}
                onSplitChange={setSplitFraction}
              />
            )}
          </div>

          {dataLoading ? (
            <div className="loading-badge">
              <span className="spinner" /> Loading forecast data…
            </div>
          ) : null}

          <Controls
            playing={playing}
            onPlayPause={() => setPlaying((p) => !p)}
            position={position}
            frameCount={HRRR_LEAD_TIME_COUNT}
            onSeek={seek}
            speed={speed}
            onSpeedChange={setSpeed}
            strategy={strategy}
            onStrategyChange={setStrategy}
            mode={mode}
            onModeChange={setMode}
          />
        </>
      ) : (
        <div className="loading">
          {error ? `Failed to load: ${error}` : "Loading HRRR forecast…"}
        </div>
      )}
    </div>
  );
}
