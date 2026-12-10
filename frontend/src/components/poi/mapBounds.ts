export interface MapViewportBounds {
  south: number;
  west: number;
  north: number;
  east: number;
}

export function isPoiInsideBounds(
  poi: { lat: number; lng: number },
  bounds: MapViewportBounds
): boolean {
  return (
    Number.isFinite(poi.lat) &&
    Number.isFinite(poi.lng) &&
    poi.lat >= bounds.south &&
    poi.lat <= bounds.north &&
    poi.lng >= bounds.west &&
    poi.lng <= bounds.east
  );
}

