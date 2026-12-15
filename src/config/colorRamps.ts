import type { ColorRampDefinition, ColorRampId } from '../types/visualization';

/**
 * Rampas cromáticas científicas calibradas para cartografía bioclimática.
 * - Frío a cálido: variables de temperatura.
 * - Azules: variables de precipitación.
 * - Viridis, Plasma, Inferno: rampas perceptualmente uniformes (estacionalidad y alternativas).
 * - Turbo: alternativa espectral de alto contraste.
 */
export const COLOR_RAMPS: Record<ColorRampId, ColorRampDefinition> = {
  'temp-cool-warm': {
    id: 'temp-cool-warm',
    name: 'Frío a cálido',
    category: 'temperature',
    description: 'Gradiente térmico de azul profundo a carmesí.',
    stops: [
      [30, 58, 138],
      [29, 78, 216],
      [56, 189, 248],
      [224, 242, 254],
      [254, 243, 199],
      [245, 158, 11],
      [220, 38, 38],
      [127, 29, 29],
    ],
  },
  'precip-blues': {
    id: 'precip-blues',
    name: 'Azules (precipitación)',
    category: 'precipitation',
    description: 'Gradiente secuencial azul para lámina pluvial.',
    stops: [
      [240, 249, 255],
      [186, 230, 253],
      [125, 211, 252],
      [56, 189, 248],
      [2, 132, 199],
      [3, 105, 161],
      [30, 64, 175],
      [23, 37, 84],
    ],
  },
  viridis: {
    id: 'viridis',
    name: 'Viridis',
    category: 'perceptual',
    description: 'Perceptualmente uniforme, apta para estacionalidad y daltonismo.',
    stops: [
      [68, 1, 84],
      [72, 40, 120],
      [62, 73, 137],
      [49, 104, 142],
      [38, 130, 142],
      [31, 158, 137],
      [53, 183, 121],
      [110, 206, 88],
      [181, 222, 43],
      [253, 231, 37],
    ],
  },
  plasma: {
    id: 'plasma',
    name: 'Plasma',
    category: 'perceptual',
    description: 'Perceptualmente uniforme de índigo a amarillo luminoso.',
    stops: [
      [13, 8, 135],
      [70, 3, 159],
      [114, 1, 168],
      [156, 23, 158],
      [189, 55, 134],
      [216, 87, 107],
      [237, 121, 83],
      [251, 159, 58],
      [253, 202, 38],
      [240, 249, 33],
    ],
  },
  inferno: {
    id: 'inferno',
    name: 'Inferno',
    category: 'perceptual',
    description: 'Perceptualmente uniforme de alto contraste luminoso.',
    stops: [
      [0, 0, 4],
      [27, 12, 65],
      [74, 12, 107],
      [120, 28, 109],
      [165, 44, 96],
      [207, 68, 70],
      [237, 105, 37],
      [251, 155, 6],
      [247, 209, 61],
      [252, 255, 164],
    ],
  },
  turbo: {
    id: 'turbo',
    name: 'Turbo',
    category: 'alternative',
    description: 'Espectral suave de alto contraste para gradaciones finas.',
    stops: [
      [48, 18, 59],
      [70, 98, 215],
      [54, 170, 249],
      [26, 228, 182],
      [114, 254, 94],
      [200, 239, 52],
      [250, 186, 57],
      [246, 107, 25],
      [203, 42, 4],
      [122, 4, 3],
    ],
  },
};

export const COLOR_RAMP_LIST: ColorRampDefinition[] = [
  COLOR_RAMPS['temp-cool-warm'],
  COLOR_RAMPS['precip-blues'],
  COLOR_RAMPS.viridis,
  COLOR_RAMPS.plasma,
  COLOR_RAMPS.inferno,
  COLOR_RAMPS.turbo,
];

const SEASONALITY_CODES = new Set(['BIO3', 'BIO4', 'BIO15']);
const PRECIPITATION_CODES = new Set([
  'BIO12',
  'BIO13',
  'BIO14',
  'BIO16',
  'BIO17',
  'BIO18',
  'BIO19',
]);

/**
 * Selecciona automáticamente la rampa recomendada según la naturaleza física de la variable.
 */
export function getDefaultRampForVariable(code: string): ColorRampId {
  if (SEASONALITY_CODES.has(code)) {
    return 'viridis';
  }
  if (PRECIPITATION_CODES.has(code)) {
    return 'precip-blues';
  }
  return 'temp-cool-warm';
}

const lutCache = new Map<ColorRampId, Uint8ClampedArray>();

/**
 * Genera una tabla de búsqueda (LUT) de 256 colores RGB para renderización rápida en Canvas.
 */
export function getColorRampLut(rampId: ColorRampId): Uint8ClampedArray {
  const cached = lutCache.get(rampId);
  if (cached) return cached;

  const { stops } = COLOR_RAMPS[rampId];
  const lut = new Uint8ClampedArray(256 * 3);
  const segmentCount = stops.length - 1;

  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    const scaled = t * segmentCount;
    const idx = Math.min(segmentCount - 1, Math.floor(scaled));
    const localT = scaled - idx;
    const c0 = stops[idx];
    const c1 = stops[idx + 1];

    lut[i * 3] = Math.round(c0[0] + (c1[0] - c0[0]) * localT);
    lut[i * 3 + 1] = Math.round(c0[1] + (c1[1] - c0[1]) * localT);
    lut[i * 3 + 2] = Math.round(c0[2] + (c1[2] - c0[2]) * localT);
  }

  lutCache.set(rampId, lut);
  return lut;
}

export function sampleRampRgb(rampId: ColorRampId, normalizedT: number): [number, number, number] {
  const lut = getColorRampLut(rampId);
  const clamped = Math.max(0, Math.min(1, normalizedT));
  const idx = Math.round(clamped * 255) * 3;
  return [lut[idx], lut[idx + 1], lut[idx + 2]];
}

export function rampToCssGradient(rampId: ColorRampId): string {
  const { stops } = COLOR_RAMPS[rampId];
  const colorStrings = stops.map(([r, g, b]) => `rgb(${r}, ${g}, ${b})`);
  return `linear-gradient(to right, ${colorStrings.join(', ')})`;
}

export interface DiscreteClassBreak {
  index: number;
  min: number;
  max: number;
  color: string;
}

export function buildDiscreteClasses(
  min: number,
  max: number,
  classCount: number,
  rampId: ColorRampId,
): DiscreteClassBreak[] {
  const safeClasses = Math.max(2, Math.min(12, Math.round(classCount)));
  const span = max - min;
  const step = span > 0 ? span / safeClasses : 0;

  return Array.from({ length: safeClasses }, (_, index) => {
    const t = safeClasses === 1 ? 0.5 : index / (safeClasses - 1);
    const [r, g, b] = sampleRampRgb(rampId, t);
    return {
      index,
      min: min + index * step,
      max: index === safeClasses - 1 ? max : min + (index + 1) * step,
      color: `rgb(${r}, ${g}, ${b})`,
    };
  });
}
