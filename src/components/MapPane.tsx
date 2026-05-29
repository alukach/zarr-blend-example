import {
  createColormapTexture,
} from "@developmentseed/deck.gl-raster/gpu-modules";
import { ZarrLayer } from "@developmentseed/deck.gl-zarr";
import type { Device, Texture } from "@luma.gl/core";
import { useEffect, useMemo, useState } from "react";
import { Map as MaplibreMap } from "react-map-gl/maplibre";
import type { ViewStateChangeEvent } from "react-map-gl/maplibre";
import * as zarr from "zarrita";
import { getTileData, type HrrrTileData } from "../hrrr/getTileData.js";
import {
  HRRR_GEOZARR_ATTRS,
  HRRR_LEAD_TIME_COUNT,
} from "../hrrr/metadata.js";
import {
  makeBlendRenderTile,
  makeDiscreteRenderTile,
} from "../hrrr/renderTile.js";
import { buildSelection } from "../hrrr/selection.js";
import { DeckGlOverlay } from "./DeckGlOverlay.js";

const MAP_STYLE_URL =
  "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";

export type ViewState = {
  longitude: number;
  latitude: number;
  zoom: number;
  bearing: number;
  pitch: number;
};

export type MapPaneProps = {
  arr: zarr.Array<"float32", zarr.Readable>;
  initTimeIdx: number;
  /** Device-agnostic colormap sprite; each pane uploads it to its own device. */
  colormapImage: ImageData;
  mode: "discrete" | "blend";
  /** Shared continuous playhead in [0, HRRR_LEAD_TIME_COUNT). */
  position: number;
  viewState: ViewState;
  onMove: (evt: ViewStateChangeEvent) => void;
  label: string;
  sublabel: string;
};

export function MapPane({
  arr,
  initTimeIdx,
  colormapImage,
  mode,
  position,
  viewState,
  onMove,
  label,
  sublabel,
}: MapPaneProps) {
  // Each map owns its own WebGL device/context — textures can't cross contexts,
  // so the colormap is uploaded per-pane from the shared ImageData.
  const [device, setDevice] = useState<Device | null>(null);
  const [colormapTexture, setColormapTexture] = useState<Texture | null>(null);

  useEffect(() => {
    if (!device) return;
    setColormapTexture(createColormapTexture(device, colormapImage));
  }, [device, colormapImage]);

  const selection = useMemo(
    () => buildSelection(initTimeIdx),
    [initTimeIdx],
  );

  // Discrete snaps to whole frames; blend feeds the fractional playhead to the
  // GPU mix(). The updateTrigger differs accordingly: discrete only re-renders
  // when the integer frame changes (visibly stepped), blend every tick.
  const layerIndex = Math.floor(position) % HRRR_LEAD_TIME_COUNT;

  const layers = useMemo(() => {
    if (!colormapTexture) return [];
    const renderTile =
      mode === "discrete"
        ? makeDiscreteRenderTile({ layerIndex, colormapTexture })
        : makeBlendRenderTile({
            position,
            frameCount: HRRR_LEAD_TIME_COUNT,
            colormapTexture,
          });

    return [
      new ZarrLayer<zarr.Readable, "float32", HrrrTileData>({
        id: `hrrr-${mode}-${initTimeIdx}`,
        node: arr,
        metadata: HRRR_GEOZARR_ATTRS,
        selection,
        getTileData,
        renderTile,
        // source.coop supports HTTP/2 multiplexing.
        maxRequests: 20,
        maxCacheSize: 10,
        opacity: 0.9,
        updateTriggers: {
          renderTile: mode === "discrete" ? [layerIndex] : [position],
        },
      } as never),
    ];
  }, [
    arr,
    colormapTexture,
    mode,
    initTimeIdx,
    selection,
    layerIndex,
    position,
  ]);

  return (
    <div className="pane">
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
      <div className="pane-badge">
        <span className="pane-badge-title">{label}</span>
        <span className="pane-badge-sub">{sublabel}</span>
      </div>
    </div>
  );
}
