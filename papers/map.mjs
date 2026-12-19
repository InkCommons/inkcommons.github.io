// The atlas's world map: one projection for the hand-drawn coastlines
// (papers/world.svg, written by papers/build/world-map.mjs) and for the
// region dots that atlas.js places over them, so the two always agree.
//
// Projection: Natural Earth (Šavrič, Patterson and Jenny), the same formula
// as d3-geo's geoNaturalEarth1, cropped to 57° S – 86° N (no Antarctica).

const RAD = Math.PI / 180;

/** Natural Earth projection of a longitude and latitude in degrees, in radians-scale units. */
function natural(lon, lat) {
  const l = lon * RAD, p = lat * RAD;
  const p2 = p * p, p4 = p2 * p2;
  return [
    l * (0.8707 - 0.131979 * p2 + p4 * (-0.013791 + p4 * (0.003971 * p2 - 0.001529 * p4))),
    p * (1.007226 + p2 * (0.015085 + p4 * (-0.044475 + 0.028874 * p2 - 0.005916 * p4))),
  ];
}

const NORTH = 86, SOUTH = -57;
const [EAST] = natural(180, 0);
const TOP = natural(0, NORTH)[1], BOTTOM = natural(0, SOUTH)[1];
/** Width of the map in SVG units; the height follows from the projection. */
export const WIDTH = 1000;
const SCALE = WIDTH / (2 * EAST);
export const HEIGHT = Math.round((TOP - BOTTOM) * SCALE * 10) / 10;

/** [x, y] in the map's SVG units (0 0 WIDTH HEIGHT), y down. */
export function project(lon, lat) {
  const [x, y] = natural(lon, lat);
  return [(x + EAST) * SCALE, (TOP - y) * SCALE];
}

/**
 * Where each catalogue region sits: a representative point [longitude,
 * latitude] and where its code is written, as an offset in CSS pixels from
 * the dot (a short ink leader joins them when the code is moved away, where
 * dots crowd as in western Europe). Regions without a place here (International
 * pedagogy, Calligraphy and historical copybooks) belong to no country and go
 * to the strip under the map.
 */
export const PLACES = {
  US: { at: [-98, 39.5], label: [0, -15] },
  GB: { at: [-1.8, 52.8], label: [-34, -18] },
  FR: { at: [2.4, 46.6], label: [-44, 3] },
  ES: { at: [-3.7, 40.2], label: [-34, 24] },
  DE: { at: [10.5, 50.8], label: [16, -20] },
  IT: { at: [12.6, 42.6], label: [-4, 34] },
  RU: { at: [60, 57], label: [0, -15] },
  AR: { at: [36, 25], label: [6, 17] },
  IN: { at: [78.5, 22], label: [0, 17] },
  CN: { at: [104, 34.5], label: [-4, 17] },
  KR: { at: [127.8, 36.4], label: [-12, -19] },
  JP: { at: [138.6, 36.6], label: [20, -12] },
};
