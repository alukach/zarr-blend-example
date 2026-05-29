import * as zarr from "zarrita";

/**
 * HRRR selection: pin init_time, keep the full lead_time dim (49 hourly
 * leads). Source store dim order is (init_time, lead_time, y, x).
 *
 * One spatial chunk already contains all 49 leads, so no lead-window slicing
 * is needed — a single fetch per viewport tile delivers the entire animation.
 */
export function buildSelection(
  initTimeIdx: number,
): Record<string, number | zarr.Slice | null> {
  return {
    init_time: initTimeIdx,
    lead_time: null,
  };
}
