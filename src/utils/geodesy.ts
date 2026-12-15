import type {
  Coordinates,
  DMSComponent,
  DMSCoordinates,
  MeasurementSegment,
  UTMCoordinates,
} from '../types/geo';

const WGS84_SEMI_MAJOR_AXIS = 6378137.0; // metros
const WGS84_FLATTENING = 1 / 298.257223563;
const WGS84_ECCENTRICITY_SQ = 2 * WGS84_FLATTENING - WGS84_FLATTENING * WGS84_FLATTENING;
const WGS84_MEAN_RADIUS = 6371008.8; // radio medio autálico IUGG en metros
const DEG_TO_RAD = Math.PI / 180;

/**
 * Normaliza la longitud al rango [-180, 180] grados decimales.
 */
export function normalizeLongitude(lng: number): number {
  let normalized = ((lng + 180) % 360 + 360) % 360 - 180;
  if (normalized === -180 && lng > 0) {
    normalized = 180;
  }
  return normalized;
}

/**
 * Restringe la latitud al rango geográfico válido [-90, 90].
 */
export function clampLatitude(lat: number): number {
  return Math.max(-90, Math.min(90, lat));
}

export function normalizeCoordinates(coords: Coordinates): Coordinates {
  return {
    lat: Number(clampLatitude(coords.lat).toFixed(6)),
    lng: Number(normalizeLongitude(coords.lng).toFixed(6)),
  };
}

/**
 * Analiza una cadena de entrada de coordenada decimal (acepta coma o punto decimal).
 */
export function parseDecimalInput(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.');
  if (!cleaned) return null;
  if (!/^[+-]?\d+(\.\d+)?$/.test(cleaned)) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

export interface CoordinateValidationResult {
  valid: boolean;
  coordinates?: Coordinates;
  latError?: string;
  lngError?: string;
}

export function validateManualCoordinates(
  latInput: string,
  lngInput: string,
): CoordinateValidationResult {
  const lat = parseDecimalInput(latInput);
  const lng = parseDecimalInput(lngInput);

  let latError: string | undefined;
  let lngError: string | undefined;

  if (lat === null) {
    latError = 'Ingrese un valor numérico válido para la latitud.';
  } else if (lat < -90 || lat > 90) {
    latError = 'La latitud debe ubicarse entre -90° y 90°.';
  }

  if (lng === null) {
    lngError = 'Ingrese un valor numérico válido para la longitud.';
  } else if (lng < -180 || lng > 180) {
    lngError = 'La longitud debe ubicarse entre -180° y 180°.';
  }

  if (latError || lngError || lat === null || lng === null) {
    return { valid: false, latError, lngError };
  }

  return {
    valid: true,
    coordinates: {
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
    },
  };
}

function toDMSComponent(value: number, axis: 'lat' | 'lng'): DMSComponent {
  const hemisphere: DMSComponent['hemisphere'] =
    axis === 'lat' ? (value >= 0 ? 'N' : 'S') : value >= 0 ? 'E' : 'O';

  const absVal = Math.abs(value);
  let degrees = Math.floor(absVal);
  const minutesFloat = (absVal - degrees) * 60;
  let minutes = Math.floor(minutesFloat);
  let seconds = Number(((minutesFloat - minutes) * 60).toFixed(2));

  if (seconds >= 60) {
    seconds = 0;
    minutes += 1;
  }
  if (minutes >= 60) {
    minutes = 0;
    degrees += 1;
  }

  return { degrees, minutes, seconds, hemisphere };
}

export function decimalToDMS(coords: Coordinates): DMSCoordinates {
  const lat = toDMSComponent(coords.lat, 'lat');
  const lng = toDMSComponent(coords.lng, 'lng');

  const formatPart = (part: DMSComponent) =>
    `${part.degrees}° ${String(part.minutes).padStart(2, '0')}' ${part.seconds
      .toFixed(2)
      .padStart(5, '0')}" ${part.hemisphere}`;

  return {
    lat,
    lng,
    formattedLat: formatPart(lat),
    formattedLng: formatPart(lng),
  };
}

/**
 * Convierte coordenadas geográficas WGS84 a proyección Universal Transversa de Mercator (UTM).
 * Válido entre 80° S y 84° N.
 */
export function latLngToUTM(coords: Coordinates): UTMCoordinates | null {
  if (coords.lat < -80 || coords.lat > 84) {
    return null;
  }

  const latRad = coords.lat * DEG_TO_RAD;
  const lngNorm = normalizeLongitude(coords.lng);
  const lngRad = lngNorm * DEG_TO_RAD;

  const zone = Math.floor((lngNorm + 180) / 6) + 1;
  const centralMeridian = ((zone - 1) * 6 - 180 + 3) * DEG_TO_RAD;

  const k0 = 0.9996;
  const e2 = WGS84_ECCENTRICITY_SQ;
  const ePrime2 = e2 / (1 - e2);

  const sinLat = Math.sin(latRad);
  const cosLat = Math.cos(latRad);
  const tanLat = Math.tan(latRad);

  const N = WGS84_SEMI_MAJOR_AXIS / Math.sqrt(1 - e2 * sinLat * sinLat);
  const T = tanLat * tanLat;
  const C = ePrime2 * cosLat * cosLat;
  const A = cosLat * (lngRad - centralMeridian);

  const M =
    WGS84_SEMI_MAJOR_AXIS *
    ((1 - e2 / 4 - (3 * e2 * e2) / 64 - (5 * e2 * e2 * e2) / 256) * latRad -
      ((3 * e2) / 8 + (3 * e2 * e2) / 32 + (45 * e2 * e2 * e2) / 1024) * Math.sin(2 * latRad) +
      ((15 * e2 * e2) / 256 + (45 * e2 * e2 * e2) / 1024) * Math.sin(4 * latRad) -
      ((35 * e2 * e2 * e2) / 3072) * Math.sin(6 * latRad));

  const easting =
    k0 *
      N *
      (A +
        ((1 - T + C) * Math.pow(A, 3)) / 6 +
        ((5 - 18 * T + T * T + 72 * C - 58 * ePrime2) * Math.pow(A, 5)) / 120) +
    500000.0;

  let northing =
    k0 *
    (M +
      N *
        tanLat *
        ((A * A) / 2 +
          ((5 - T + 9 * C + 4 * C * C) * Math.pow(A, 4)) / 24 +
          ((61 - 58 * T + T * T + 600 * C - 330 * ePrime2) * Math.pow(A, 6)) / 720));

  const hemisphere: 'N' | 'S' = coords.lat >= 0 ? 'N' : 'S';
  if (coords.lat < 0) {
    northing += 10000000.0;
  }

  const utmBands = 'CDEFGHJKLMNPQRSTUVWX';
  const bandIndex = Math.min(utmBands.length - 1, Math.max(0, Math.floor((coords.lat + 80) / 8)));
  const band = utmBands[bandIndex];

  return {
    zone,
    hemisphere,
    easting: Number(easting.toFixed(1)),
    northing: Number(northing.toFixed(1)),
    band,
  };
}

/**
 * Calcula la distancia geodésica (fórmula de Haversine sobre radio medio WGS84) en metros.
 */
export function haversineDistanceMeters(a: Coordinates, b: Coordinates): number {
  const dLat = (b.lat - a.lat) * DEG_TO_RAD;
  const dLng = (b.lng - a.lng) * DEG_TO_RAD;
  const lat1 = a.lat * DEG_TO_RAD;
  const lat2 = b.lat * DEG_TO_RAD;

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);

  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
  return WGS84_MEAN_RADIUS * c;
}

export function computePolylineMetrics(vertices: Coordinates[]): {
  segments: MeasurementSegment[];
  totalMeters: number;
} {
  const segments: MeasurementSegment[] = [];
  let totalMeters = 0;

  for (let i = 0; i < vertices.length - 1; i++) {
    const distanceMeters = haversineDistanceMeters(vertices[i], vertices[i + 1]);
    segments.push({
      fromIndex: i,
      toIndex: i + 1,
      distanceMeters,
    });
    totalMeters += distanceMeters;
  }

  return { segments, totalMeters };
}

/**
 * Calcula el área geodésica esférica de un polígono en metros cuadrados (fórmula de exceso esférico).
 */
export function computeSphericalPolygonAreaSqMeters(vertices: Coordinates[]): number {
  if (vertices.length < 3) return 0;

  let total = 0;
  const n = vertices.length;

  for (let i = 0; i < n; i++) {
    const p1 = vertices[i];
    const p2 = vertices[(i + 1) % n];

    const lng1 = p1.lng * DEG_TO_RAD;
    const lng2 = p2.lng * DEG_TO_RAD;
    const lat1 = p1.lat * DEG_TO_RAD;
    const lat2 = p2.lat * DEG_TO_RAD;

    total += (lng2 - lng1) * (2 + Math.sin(lat1) + Math.sin(lat2));
  }

  return Math.abs((total * WGS84_MEAN_RADIUS * WGS84_MEAN_RADIUS) / 2);
}

export function computePolygonMetrics(vertices: Coordinates[]): {
  areaSqMeters: number;
  hectares: number;
  areaSqKm: number;
  perimeterMeters: number;
} {
  if (vertices.length < 2) {
    return { areaSqMeters: 0, hectares: 0, areaSqKm: 0, perimeterMeters: 0 };
  }

  let perimeterMeters = 0;
  for (let i = 0; i < vertices.length - 1; i++) {
    perimeterMeters += haversineDistanceMeters(vertices[i], vertices[i + 1]);
  }
  if (vertices.length >= 3) {
    perimeterMeters += haversineDistanceMeters(vertices[vertices.length - 1], vertices[0]);
  }

  const areaSqMeters = computeSphericalPolygonAreaSqMeters(vertices);
  return {
    areaSqMeters,
    hectares: areaSqMeters / 10000,
    areaSqKm: areaSqMeters / 1_000_000,
    perimeterMeters,
  };
}

export function formatDistance(meters: number): { value: string; unit: string } {
  if (meters >= 1000) {
    const km = meters / 1000;
    return {
      value: km.toLocaleString('es-MX', {
        minimumFractionDigits: km >= 100 ? 1 : 2,
        maximumFractionDigits: km >= 100 ? 1 : 2,
      }),
      unit: 'km',
    };
  }

  return {
    value: meters.toLocaleString('es-MX', {
      minimumFractionDigits: meters < 10 ? 1 : 0,
      maximumFractionDigits: meters < 10 ? 1 : 0,
    }),
    unit: 'm',
  };
}

export function formatAreaPrimary(areaSqMeters: number): { value: string; unit: string } {
  if (areaSqMeters >= 1_000_000) {
    const km2 = areaSqMeters / 1_000_000;
    return {
      value: km2.toLocaleString('es-MX', {
        minimumFractionDigits: km2 >= 100 ? 1 : 2,
        maximumFractionDigits: km2 >= 100 ? 1 : 2,
      }),
      unit: 'km²',
    };
  }
  if (areaSqMeters >= 10_000) {
    const ha = areaSqMeters / 10_000;
    return {
      value: ha.toLocaleString('es-MX', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
      unit: 'ha',
    };
  }
  return {
    value: areaSqMeters.toLocaleString('es-MX', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }),
    unit: 'm²',
  };
}

export function formatDecimalCoord(value: number, decimals = 6): string {
  return value.toFixed(decimals);
}
