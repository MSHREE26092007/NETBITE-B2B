import { BONDABITES_KITCHEN } from "./snack-builder-data";
import { CHENNAI_ZONES } from "./netbite-data";

export function kitchenLocation(r: {
  id: string;
  area?: string;
  lat?: number;
  lng?: number;
}) {
  if (r.id === BONDABITES_KITCHEN.id) return BONDABITES_KITCHEN;
  if (r.lat && r.lng && Math.abs(r.lat) <= 90 && Math.abs(r.lng) <= 180)
    return { lat: r.lat, lng: r.lng };
  return (
    CHENNAI_ZONES.find(
      (z) => z.label.toLowerCase() === r.area?.toLowerCase(),
    ) ?? CHENNAI_ZONES[2]
  );
}
