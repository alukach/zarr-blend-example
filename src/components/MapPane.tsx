import type { Device } from "@luma.gl/core";
import { useMemo, useState } from "react";
import { Map as MaplibreMap } from "react-map-gl/maplibre";
import type { ViewStateChangeEvent } from "react-map-gl/maplibre";
import * as zarr from "zarrita";
import { buildZarrLayer } from "../hrrr/buildLayer.js";
import type { LayerStrategy } from "../hrrr/strategies.js";
import { useColormapTexture } from "../hooks/useColormapTexture.js";
import { DeckGlOverlay } from "./DeckGlOverlay.js";

export type ViewState = {
  longitude: number;
  latitude: number;
  zoom: number;
  bearing: number;
  pitch: number;
};

export const MAP_STYLE_URL =
  "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";

export type MapPaneProps = {
  arr: zarr.Array<"float32", zarr.Readable>;
  initTimeIdx: number;
  /** Device-agnostic colormap sprite; each pane uploads it to its own device. */
  colormapImage: ImageData;
  strategy: LayerStrategy;
  /** Shared continuous playhead in [0, HRRR_LEAD_TIME_COUNT). */
  position: number;
  viewState: ViewState;
  onMove: (evt: ViewStateChangeEvent) => void;
  onViewportLoad: () => void;
  label: string;
  sublabel: string;
  /** Which corner the label badge sits in. */
  badgeSide?: "left" | "right";
};

/**
 * One map rendering the full-extent HRRR raster. Fills its parent container;
 * the parent decides layout (a flex slot in side-by-side, a stacked + clipped
 * layer in split mode).
 */
export function MapPane({
  arr,
  initTimeIdx,
  colormapImage,
  strategy,
  position,
  viewState,
  onMove,
  onViewportLoad,
  label,
  sublabel,
  badgeSide = "left",
}: MapPaneProps) {
  const [device, setDevice] = useState<Device | null>(null);
  const colormapTexture = useColormapTexture(device, colormapImage);

  const layers = useMemo(() => {
    if (!colormapTexture) return [];
    return [
      buildZarrLayer({
        id: `hrrr-${strategy}-${initTimeIdx}`,
        arr,
        initTimeIdx,
        colormapTexture,
        strategy,
        position,
        onViewportLoad,
      }),
    ];
  }, [arr, colormapTexture, strategy, initTimeIdx, position, onViewportLoad]);

  return (
    <div className="map-pane">
      <MaplibreMap
        {...viewState}
        onMove={onMove}
        mapStyle={MAP_STYLE_URL}
        attributionControl={false}
        dragRotate={false}
        touchZoomRotate={false}
      >
        <DeckGlOverlay
          layers={layers as never}
          onDeviceInitialized={setDevice}
        />
      </MaplibreMap>
      <div className={`pane-badge ${badgeSide === "right" ? "pane-badge-right" : ""}`}>
        <span className="pane-badge-title">{label}</span>
        <span className="pane-badge-sub">{sublabel}</span>
      </div>
    </div>
  );
}
