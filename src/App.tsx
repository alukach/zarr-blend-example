import {
  decodeColormapSprite,
} from "@developmentseed/deck.gl-raster/gpu-modules";
import colormapsPngUrl from "@developmentseed/deck.gl-raster/gpu-modules/colormaps.png";
import { useCallback, useEffect, useState } from "react";
import type { ViewStateChangeEvent } from "react-map-gl/maplibre";
import * as zarr from "zarrita";
import { MapPane, type ViewState } from "./components/MapPane.js";
import {
  FIELD_NAME,
  HRRR_LEAD_TIME_COUNT,
  initTimeIdxFromDate,
  ZARR_URL,
} from "./hrrr/metadata.js";
import { positionFromElapsed } from "./hrrr/frameClock.js";

/** Frames per second of forecast time (49 hourly frames loop continuously). */
const FRAMES_PER_SEC = 4;

/** Pin a recent, complete forecast init_time. */
const DEFAULT_INIT_DATE = new Date("2026-05-15T00:00:00Z");

const INITIAL_VIEW: ViewState = {
  longitude: -96,
  latitude: 39,
  zoom: 3.4,
  bearing: 0,
  pitch: 0,
};

export default function App() {
  const [arr, setArr] = useState<zarr.Array<
    "float32",
    zarr.Readable
  > | null>(null);
  const [initTimeIdx, setInitTimeIdx] = useState(0);
  const [colormapImage, setColormapImage] = useState<ImageData | null>(null);
  const [position, setPosition] = useState(0);
  const [viewState, setViewState] = useState<ViewState>(INITIAL_VIEW);
  const [error, setError] = useState<string | null>(null);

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

  // --- Shared animation clock: one rAF loop drives both panes' playhead. ---
  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const loop = (now: number) => {
      setPosition(
        positionFromElapsed(now - start, FRAMES_PER_SEC, HRRR_LEAD_TIME_COUNT),
      );
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  // --- Linked camera: whichever map moves writes the shared view state.
  // Programmatic prop updates on the partner map do not re-fire onMove, so a
  // shared value needs no feedback guard. ---
  const handleMove = useCallback((evt: ViewStateChangeEvent) => {
    const { longitude, latitude, zoom, bearing, pitch } = evt.viewState;
    setViewState({ longitude, latitude, zoom, bearing, pitch });
  }, []);

  const ready = arr && colormapImage;

  return (
    <div className="app">
      {ready ? (
        <>
          <MapPane
            arr={arr}
            initTimeIdx={initTimeIdx}
            colormapImage={colormapImage}
            mode="discrete"
            position={position}
            viewState={viewState}
            onMove={handleMove}
            label="Frame-by-frame"
            sublabel="snaps to each hourly forecast frame"
          />
          <div className="divider" />
          <MapPane
            arr={arr}
            initTimeIdx={initTimeIdx}
            colormapImage={colormapImage}
            mode="blend"
            position={position}
            viewState={viewState}
            onMove={handleMove}
            label="Smoothed"
            sublabel="GPU cross-fade between frames"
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
