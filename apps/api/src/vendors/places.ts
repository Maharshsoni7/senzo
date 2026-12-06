import type { Bindings } from '../env';
import { AppError } from '../lib/errors';
import { distanceKm } from '../lib/geo';

export type PlaceSuggestion = { placeId: string; primary: string; secondary: string };
export type Place = {
  placeId: string | null;
  area: string;
  city: string;
  pincode: string;
  lat: number;
  lng: number;
};

export interface PlacesClient {
  autocomplete(q: string, session: string): Promise<PlaceSuggestion[]>;
  details(placeId: string, session: string): Promise<Place>;
  reverse(lat: number, lng: number): Promise<Place>;
}

const TIMEOUT_MS = 5_000;
// Bias results to Ahmedabad (Places API New, circle in metres).
const BIAS = { circle: { center: { latitude: 23.03, longitude: 72.58 }, radius: 50_000 } };

type Component = { longText: string; types: string[] };
type GeoComponent = { long_name: string; types: string[] };

function pick(parts: { text: string; types: string[] }[], ...types: string[]) {
  for (const t of types) {
    const hit = parts.find((p) => p.types.includes(t));
    if (hit) return hit.text;
  }
  return '';
}

function googlePlaces(key: string): PlacesClient {
  const fail = () => new AppError('INTERNAL', 502, 'Address lookup is unavailable, try again');
  async function call<T>(url: string, init: RequestInit = {}) {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) }).catch(
      () => null,
    );
    if (!res?.ok) throw fail();
    return (await res.json()) as T;
  }
  const toPlace = (
    placeId: string | null,
    lat: number,
    lng: number,
    parts: { text: string; types: string[] }[],
  ): Place => ({
    placeId,
    area: pick(parts, 'sublocality_level_1', 'sublocality', 'neighborhood', 'locality'),
    city: pick(parts, 'locality', 'administrative_area_level_3'),
    pincode: pick(parts, 'postal_code'),
    lat,
    lng,
  });

  return {
    async autocomplete(q, session) {
      const body = await call<{
        suggestions?: {
          placePrediction?: {
            placeId: string;
            structuredFormat: { mainText: { text: string }; secondaryText?: { text: string } };
          };
        }[];
      }>('https://places.googleapis.com/v1/places:autocomplete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key },
        body: JSON.stringify({
          input: q,
          sessionToken: session,
          includedRegionCodes: ['in'],
          locationBias: BIAS,
        }),
      });
      return (body.suggestions ?? [])
        .flatMap((s) => (s.placePrediction ? [s.placePrediction] : []))
        .slice(0, 5)
        .map((p) => ({
          placeId: p.placeId,
          primary: p.structuredFormat.mainText.text,
          secondary: p.structuredFormat.secondaryText?.text ?? '',
        }));
    },
    async details(placeId, session) {
      const p = await call<{
        location: { latitude: number; longitude: number };
        addressComponents: Component[];
      }>(
        `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?sessionToken=${encodeURIComponent(session)}`,
        { headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'location,addressComponents' } },
      );
      return toPlace(
        placeId,
        p.location.latitude,
        p.location.longitude,
        p.addressComponents.map((c) => ({ text: c.longText, types: c.types })),
      );
    },
    async reverse(lat, lng) {
      const g = await call<{ results: { place_id: string; address_components: GeoComponent[] }[] }>(
        `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&key=${key}`,
      );
      const top = g.results[0];
      if (!top) throw new AppError('NOT_FOUND', 404, 'No address found here');
      return toPlace(
        top.place_id,
        lat,
        lng,
        top.address_components.map((c) => ({ text: c.long_name, types: c.types })),
      );
    },
  };
}

/** Dev and tests without a key. Sanand and Gandhinagar sit outside Ahmedabad West. */
export const STAND_IN_PLACES: (Place & { placeId: string })[] = [
  {
    placeId: 'dev_bodakdev',
    area: 'Bodakdev',
    city: 'Ahmedabad',
    pincode: '380054',
    lat: 23.039,
    lng: 72.507,
  },
  {
    placeId: 'dev_prahlad_nagar',
    area: 'Prahlad Nagar',
    city: 'Ahmedabad',
    pincode: '380015',
    lat: 23.012,
    lng: 72.511,
  },
  {
    placeId: 'dev_satellite',
    area: 'Satellite',
    city: 'Ahmedabad',
    pincode: '380015',
    lat: 23.03,
    lng: 72.525,
  },
  {
    placeId: 'dev_vastrapur',
    area: 'Vastrapur',
    city: 'Ahmedabad',
    pincode: '380015',
    lat: 23.037,
    lng: 72.529,
  },
  {
    placeId: 'dev_thaltej',
    area: 'Thaltej',
    city: 'Ahmedabad',
    pincode: '380059',
    lat: 23.05,
    lng: 72.5,
  },
  {
    placeId: 'dev_navrangpura',
    area: 'Navrangpura',
    city: 'Ahmedabad',
    pincode: '380009',
    lat: 23.036,
    lng: 72.561,
  },
  {
    placeId: 'dev_sanand',
    area: 'Sanand',
    city: 'Sanand',
    pincode: '382110',
    lat: 22.992,
    lng: 72.381,
  },
  {
    placeId: 'dev_gandhinagar',
    area: 'Sector 21',
    city: 'Gandhinagar',
    pincode: '382021',
    lat: 23.226,
    lng: 72.65,
  },
];

const standIn: PlacesClient = {
  async autocomplete(q) {
    const needle = q.trim().toLowerCase();
    return STAND_IN_PLACES.filter(
      (p) => needle && `${p.area} ${p.city}`.toLowerCase().includes(needle),
    )
      .slice(0, 5)
      .map((p) => ({ placeId: p.placeId, primary: p.area, secondary: `${p.city}, Gujarat` }));
  },
  async details(placeId) {
    const p = STAND_IN_PLACES.find((x) => x.placeId === placeId);
    if (!p) throw new AppError('NOT_FOUND', 404, 'No such place');
    return p;
  },
  async reverse(lat, lng) {
    const near = [...STAND_IN_PLACES].sort(
      (a, b) => distanceKm(lat, lng, a.lat, a.lng) - distanceKm(lat, lng, b.lat, b.lng),
    )[0]!;
    return { ...near, lat, lng };
  },
};

export function placesClient(env: Pick<Bindings, 'ENVIRONMENT' | 'GOOGLE_PLACES_KEY'>) {
  if (env.GOOGLE_PLACES_KEY) return googlePlaces(env.GOOGLE_PLACES_KEY);
  if (env.ENVIRONMENT !== 'production') return standIn;
  throw new AppError('INTERNAL', 503, 'Address lookup not configured');
}
