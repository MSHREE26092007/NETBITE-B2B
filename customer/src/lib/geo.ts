/** Haversine distance in kilometres */
export function distanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** Default neighbourhood: OMR, Chennai */
export const DEFAULT_LOCATION = {
  label: "OMR, Chennai",
  lat: 12.9369,
  lng: 80.2367,
  radiusKm: 15,
} as const;

export const NEIGHBOURHOODS = [
  { label: "OMR", lat: 12.9369, lng: 80.2367 },
  { label: "Velachery", lat: 12.9815, lng: 80.218 },
  { label: "Vandalur", lat: 12.8926, lng: 80.0815 },
  { label: "Kelambakkam", lat: 12.7897, lng: 80.2206 },
] as const;
