// Pure follow-camera rule (no React Native, no maps). Same rule as the web dashboard
// (`shouldRecenter` in its fleetView, covered by its unit tests).

/** Visible area of the map in degrees (west/east longitude, south/north latitude). */
export interface ViewBounds { west: number; south: number; east: number; north: number }

/** Share of the view, on each side, that counts as "near the edge" when following a vehicle. */
export const FOLLOW_EDGE_RATIO = 0.2;

/** Bounds of a react-native-maps region (center plus full deltas). */
export function regionBounds(r: { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number }): ViewBounds {
  return {
    west: r.longitude - r.longitudeDelta / 2, east: r.longitude + r.longitudeDelta / 2,
    south: r.latitude - r.latitudeDelta / 2, north: r.latitude + r.latitudeDelta / 2,
  };
}

/**
 * True when the followed position is outside the view or inside its outer band, so the map
 * should recenter on it. Invalid input returns false. Assumes the view does not cross the
 * antimeridian (the fleet operates far from it).
 */
export function shouldRecenter(
  position: { latitude: number; longitude: number },
  view: ViewBounds,
  edgeRatio: number = FOLLOW_EDGE_RATIO,
): boolean {
  const values = [position.latitude, position.longitude, view.west, view.south, view.east, view.north, edgeRatio];
  if (!values.every(Number.isFinite)) return false;
  const width = view.east - view.west;
  const height = view.north - view.south;
  if (width <= 0 || height <= 0) return false;
  const ratio = Math.min(Math.max(edgeRatio, 0), 0.45);
  const insetX = width * ratio;
  const insetY = height * ratio;
  return position.longitude < view.west + insetX || position.longitude > view.east - insetX
    || position.latitude < view.south + insetY || position.latitude > view.north - insetY;
}
