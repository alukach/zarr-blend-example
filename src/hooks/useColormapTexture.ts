import { createColormapTexture } from "@developmentseed/deck.gl-raster/gpu-modules";
import type { Device, Texture } from "@luma.gl/core";
import { useEffect, useState } from "react";

/**
 * Upload the (device-agnostic) colormap sprite to a given WebGL device. Each
 * map owns its own device/context, so textures can't cross contexts — every
 * map calls this with its own `device` and the shared `ImageData`.
 */
export function useColormapTexture(
  device: Device | null,
  colormapImage: ImageData,
): Texture | null {
  const [texture, setTexture] = useState<Texture | null>(null);
  useEffect(() => {
    if (!device) return;
    setTexture(createColormapTexture(device, colormapImage));
  }, [device, colormapImage]);
  return texture;
}
