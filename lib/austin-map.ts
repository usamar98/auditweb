export const AUSTIN_MAP_WIDTH = 1400;
export const AUSTIN_MAP_HEIGHT = 900;
export const AUSTIN_MAP_EXTENT = {
  west: -97.798,
  east: -97.679,
  north: 30.304,
  south: 30.238,
} as const;

export const AUSTIN_MAP_SRC = "/maps/austin-streets.svg";
export const AUSTIN_MAP_ATTRIBUTION = "U.S. Census Bureau · USGS";
export const AUSTIN_MAP_SOURCE_URL =
  "https://www.census.gov/geographies/mapping-files/time-series/geo/tiger-line-file.2025.html";
export const AUSTIN_MAP_PARKS_SOURCE_URL = "https://doi.org/10.5066/P96WBCHS";

/** Map geographic degrees to the north-up SVG's local equirectangular grid. */
export function projectAustinPoint(latitude: number, longitude: number) {
  const { west, east, north, south } = AUSTIN_MAP_EXTENT;
  return {
    x: ((longitude - west) / (east - west)) * AUSTIN_MAP_WIDTH,
    y: ((north - latitude) / (north - south)) * AUSTIN_MAP_HEIGHT,
  };
}
