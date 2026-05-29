import { COLORMAP_INDEX } from "@developmentseed/deck.gl-raster/gpu-modules";

/**
 * GeoZarr metadata for the dynamical.org NOAA HRRR 48-hour forecast store.
 *
 * The store is a Lambert Conformal Conic grid on a sphere R=6371229 m
 * (central meridian -97.5, latitude of origin 38.5, both standard parallels
 * 38.5). `ZarrLayer` reprojects to Web Mercator on the fly via proj4 + the
 * WKT in `proj:wkt2`, so we never touch projection math ourselves.
 *
 * Trimmed from kentstephen/zarr-road-risk `gefs/metadata.ts` — this demo
 * renders a single variable, so the multi-field picker and LCR side-channel
 * bindings are dropped.
 */
const HRRR_WKT = `PROJCS["unnamed",GEOGCS["Coordinate System imported from GRIB file",DATUM["unnamed",SPHEROID["Sphere",6371229,0]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433,AUTHORITY["EPSG","9122"]]],PROJECTION["Lambert_Conformal_Conic_2SP"],PARAMETER["latitude_of_origin",38.5],PARAMETER["central_meridian",-97.5],PARAMETER["standard_parallel_1",38.5],PARAMETER["standard_parallel_2",38.5],PARAMETER["false_easting",0],PARAMETER["false_northing",0],UNIT["Metre",1],AXIS["Easting",EAST],AXIS["Northing",NORTH]]`;

export const HRRR_GEOZARR_ATTRS = {
  "spatial:dimensions": ["y", "x"],
  "spatial:transform": [3000, 0, -2699020.142521929, 0, -3000, 1588193.847443335],
  "spatial:shape": [1059, 1799],
  "proj:wkt2": HRRR_WKT,
} as const;

/** Inner Lambert grid (matches `spatial_ref/zarr.json` GeoTransform). */
export const HRRR_GRID = {
  x0: -2699020.142521929,
  dx: 3000,
  width: 1799,
  y0: 1588193.847443335,
  dy: -3000,
  height: 1059,
} as const;

/** Lead-time schedule: 49 hourly steps, 0..48. One zarr chunk holds them all. */
export const HRRR_LEAD_TIME_COUNT = 49;

/** Public zarr v3 store (CORS `*`, range requests — browser-readable directly). */
export const ZARR_URL =
  "https://data.source.coop/dynamical/noaa-hrrr-forecast-48-hour/v0.1.0.zarr";

/** The single variable this demo animates. */
export const FIELD_NAME = "total_cloud_cover_atmosphere" as const;

/** Display config for `total_cloud_cover_atmosphere` (zarr-road-risk's default). */
export const FIELD = {
  id: FIELD_NAME,
  label: "Total cloud cover",
  /** GPU samples raw zarr units; rescale bounds are in those same units (%). */
  rescaleMin: 0,
  rescaleMax: 100,
  colormapIndex: COLORMAP_INDEX.blues,
  reversed: false,
  unit: "%",
  /**
   * Soft coverage ramp (raw % units): cloud cover fades in from transparent at
   * 0% to fully opaque at this value. Replaces a hard clear-sky cutoff so cloud
   * edges fade through transparency instead of popping a white fringe.
   */
  alphaRamp: 6,
} as const;

/** HRRR inits every 6 h since 2018-07-13 12:00 UTC (root `time_resolution`). */
export const INIT_TIME_ORIGIN = new Date("2018-07-13T12:00:00Z");
const MS_PER_INIT_STEP = 6 * 60 * 60 * 1000;

/** Nearest init_time index for a date, clamped to [0, maxIdx]. */
export function initTimeIdxFromDate(date: Date, maxIdx: number): number {
  const stepDiff = Math.round(
    (date.getTime() - INIT_TIME_ORIGIN.getTime()) / MS_PER_INIT_STEP,
  );
  return Math.max(0, Math.min(maxIdx, stepDiff));
}
