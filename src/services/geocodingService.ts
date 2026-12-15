import type { Coordinates, GeocodingResult, LocalityInfo } from '../types/geo';

interface NominatimAddress {
  city?: string;
  town?: string;
  village?: string;
  hamlet?: string;
  municipality?: string;
  county?: string;
  state?: string;
  region?: string;
  country?: string;
  suburb?: string;
  natural?: string;
  peak?: string;
}

interface NominatimItem {
  place_id: number;
  lat: string;
  lon: string;
  display_name: string;
  name?: string;
  type?: string;
  class?: string;
  boundingbox?: [string, string, string, string];
  address?: NominatimAddress;
}

const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org';

function extractLocalityInfo(item: NominatimItem): LocalityInfo {
  const addr = item.address;
  const primaryName =
    item.name ||
    addr?.city ||
    addr?.town ||
    addr?.village ||
    addr?.hamlet ||
    addr?.municipality ||
    addr?.natural ||
    addr?.peak ||
    item.display_name.split(',')[0].trim();

  const municipality = addr?.municipality || addr?.county || addr?.city || addr?.town;
  const state = addr?.state || addr?.region;
  const country = addr?.country;

  return {
    displayName: item.display_name,
    primaryName,
    municipality: municipality !== primaryName ? municipality : undefined,
    state,
    country,
    category: item.type || item.class,
  };
}

function buildSecondaryContext(locality: LocalityInfo): string {
  const parts = [locality.municipality, locality.state, locality.country].filter(
    (part): part is string => Boolean(part && part.trim()),
  );
  if (parts.length > 0) {
    return parts.join(', ');
  }
  const segments = locality.displayName.split(',').slice(1).map((s) => s.trim());
  return segments.slice(0, 3).join(', ');
}

/**
 * Busca localidades mediante el servicio abierto Nominatim de OpenStreetMap.
 * Prioriza resultados relevantes en español sin requerir claves privadas.
 */
export async function searchLocalities(
  query: string,
  signal?: AbortSignal,
): Promise<GeocodingResult[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const params = new URLSearchParams({
    q: trimmed,
    format: 'jsonv2',
    addressdetails: '1',
    limit: '6',
    'accept-language': 'es',
  });

  const response = await fetch(`${NOMINATIM_BASE}/search?${params.toString()}`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
    },
    signal,
  });

  if (!response.ok) {
    throw new Error(`El servicio de geocodificación respondió con estado ${response.status}.`);
  }

  const data = (await response.json()) as NominatimItem[];
  if (!Array.isArray(data)) return [];

  return data.map((item) => {
    const locality = extractLocalityInfo(item);
    const boundingBox: [number, number, number, number] | undefined =
      item.boundingbox && item.boundingbox.length === 4
        ? [
            Number(item.boundingbox[0]),
            Number(item.boundingbox[1]),
            Number(item.boundingbox[2]),
            Number(item.boundingbox[3]),
          ]
        : undefined;

    return {
      id: String(item.place_id),
      displayName: item.display_name,
      primaryName: locality.primaryName,
      secondaryContext: buildSecondaryContext(locality),
      coordinates: {
        lat: Number(Number(item.lat).toFixed(6)),
        lng: Number(Number(item.lon).toFixed(6)),
      },
      boundingBox,
      locality,
    };
  });
}

/**
 * Obtiene la referencia administrativa y toponímica para una coordenada dada.
 */
export async function reverseGeocode(
  coords: Coordinates,
  signal?: AbortSignal,
): Promise<LocalityInfo | null> {
  const params = new URLSearchParams({
    lat: coords.lat.toFixed(6),
    lon: coords.lng.toFixed(6),
    format: 'jsonv2',
    addressdetails: '1',
    zoom: '14',
    'accept-language': 'es',
  });

  const response = await fetch(`${NOMINATIM_BASE}/reverse?${params.toString()}`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
    },
    signal,
  });

  if (!response.ok) {
    throw new Error(`No fue posible consultar la referencia geográfica (${response.status}).`);
  }

  const data = (await response.json()) as NominatimItem & { error?: string };
  if (!data || data.error || !data.display_name) {
    return null;
  }

  return extractLocalityInfo(data);
}
