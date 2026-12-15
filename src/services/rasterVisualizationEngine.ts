import type { GeoTIFFImage } from 'geotiff';
import { getColorRampLut } from '../config/colorRamps';
import { BIOCLIM_VARIABLES } from '../config/worldclim';
import type { PixelGeometry, RasterSourceDiagnostics, RasterValueStatus } from '../types/bioclima';
import type { Coordinates } from '../types/geo';
import type {
  IdentifiedBandValue,
  RasterIdentifyResult,
  RasterLayerStyle,
  RenderedRasterOverlay,
  VisualizationWindowData,
} from '../types/visualization';

const FLOAT32_EXTREME_NODATA_THRESHOLD = 1e30;
const KM_PER_DEG_LAT = 111.32;
const MAX_CACHE_ENTRIES = 16;

interface ViewportRect {
  south: number;
  west: number;
  north: number;
  east: number;
}

const windowCache = new Map<string, VisualizationWindowData>();

function putCache(key: string, value: VisualizationWindowData): void {
  if (windowCache.has(key)) {
    windowCache.delete(key);
  }
  windowCache.set(key, value);
  while (windowCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = windowCache.keys().next().value;
    if (oldestKey === undefined) break;
    windowCache.delete(oldestKey);
  }
}

export function clearVisualizationCache(): void {
  windowCache.clear();
}

function isNoDataValue(value: number, noDataTagValue: number | null): boolean {
  if (!Number.isFinite(value)) return true;
  if (Math.abs(value) >= FLOAT32_EXTREME_NODATA_THRESHOLD) return true;
  if (noDataTagValue !== null && Number.isFinite(noDataTagValue)) {
    const tol = Math.max(1e-6, Math.abs(noDataTagValue) * 1e-6);
    if (Math.abs(value - noDataTagValue) <= tol) return true;
  }
  return false;
}

function classifySingleValue(value: number, noDataTagValue: number | null): RasterValueStatus {
  if (isNoDataValue(value, noDataTagValue)) return 'nodata';
  if (Object.is(value, -0) || value === 0) return 'zero';
  return 'valid';
}

/**
 * Lee únicamente la ventana geográfica visible de una banda del GeoTIFF para visualización.
 * - Nunca modifica los datos originales del ráster.
 * - En archivos por franjas (strip-based) con zoom alejado, lee solo las filas muestreadas
 *   necesarias para la resolución de pantalla en lotes concurrentes cancelables.
 * - En archivos teselados (COG) o vistas cercanas, utiliza lectura directa de ventana.
 */
export async function readViewportBandWindow(
  image: GeoTIFFImage,
  diagnostics: RasterSourceDiagnostics,
  bandIndex: number,
  viewport: ViewportRect,
  signal?: AbortSignal,
): Promise<VisualizationWindowData | null> {
  if (bandIndex < 0 || bandIndex >= diagnostics.bandCount) {
    return null;
  }

  const [minX, minY, maxX, maxY] = diagnostics.bbox;
  const { width, height, resolutionXDeg, resolutionYDeg, noDataTagValue } = diagnostics;

  // Intersección estricta entre la vista actual del mapa y la cobertura del GeoTIFF
  const clipWest = Math.max(minX, viewport.west);
  const clipEast = Math.min(maxX, viewport.east);
  const clipSouth = Math.max(minY, viewport.south);
  const clipNorth = Math.min(maxY, viewport.north);

  if (clipEast <= clipWest || clipNorth <= clipSouth) {
    return null;
  }

  const col0 = Math.max(0, Math.floor((clipWest - minX) / resolutionXDeg));
  const col1 = Math.min(width, Math.ceil((clipEast - minX) / resolutionXDeg));
  const row0 = Math.max(0, Math.floor((maxY - clipNorth) / resolutionYDeg));
  const row1 = Math.min(height, Math.ceil((maxY - clipSouth) / resolutionYDeg));

  const winW = col1 - col0;
  const winH = row1 - row0;
  if (winW <= 0 || winH <= 0) {
    return null;
  }

  // Presupuesto de resolución exclusivamente visual (preservando nativo al acercar)
  const isRemote = diagnostics.sourceType === 'remote';
  const maxVisualWidth = isRemote ? (image.isTiled ? 320 : 180) : 384;
  const maxVisualHeight = isRemote ? (image.isTiled ? 220 : 110) : 256;

  const scale = Math.min(1, maxVisualWidth / winW, maxVisualHeight / winH);
  const outW = Math.max(1, Math.round(winW * scale));
  const outH = Math.max(1, Math.round(winH * scale));
  const isDownsampled = outW < winW || outH < winH;

  const cacheKey = `${diagnostics.loadedAt}|${bandIndex}|${col0},${row0},${col1},${row1}|${outW}x${outH}`;
  const cached = windowCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const values = new Float32Array(outW * outH);
  const isThinStripLayout = !image.isTiled && image.getTileHeight() <= 4;

  if (isThinStripLayout && winH > outH) {
    // Lectura optimizada por filas muestreadas para evitar decodificar todo el archivo de 190 MB
    const batchSize = isRemote ? 8 : 16;
    for (let yStart = 0; yStart < outH; yStart += batchSize) {
      if (signal?.aborted) {
        throw new DOMException('Renderización cancelada', 'AbortError');
      }

      const yEnd = Math.min(outH, yStart + batchSize);
      const promises: Promise<{ y: number; rowData: ArrayLike<number> }>[] = [];

      for (let y = yStart; y < yEnd; y++) {
        const srcRow = Math.min(
          row1 - 1,
          row0 + Math.floor(((y + 0.5) * winH) / outH),
        );
        promises.push(
          image
            .readRasters({
              window: [col0, srcRow, col1, srcRow + 1],
              samples: [bandIndex],
              width: outW,
              height: 1,
              resampleMethod: 'nearest',
              interleave: false,
              signal,
            })
            .then((rasters) => ({
              y,
              rowData: rasters[0] as ArrayLike<number>,
            })),
        );
      }

      const batchResults = await Promise.all(promises);
      for (const { y, rowData } of batchResults) {
        const offset = y * outW;
        for (let x = 0; x < outW; x++) {
          values[offset + x] = Number(rowData[x]);
        }
      }
    }
  } else {
    if (signal?.aborted) {
      throw new DOMException('Renderización cancelada', 'AbortError');
    }

    const rasters = await image.readRasters({
      window: [col0, row0, col1, row1],
      samples: [bandIndex],
      width: outW,
      height: outH,
      resampleMethod: 'nearest',
      interleave: false,
      signal,
    });
    const bandArr = rasters[0] as ArrayLike<number>;
    for (let i = 0; i < values.length; i++) {
      values[i] = Number(bandArr[i]);
    }
  }

  let dataMin = Number.POSITIVE_INFINITY;
  let dataMax = Number.NEGATIVE_INFINITY;
  let validPixels = 0;
  let zeroPixels = 0;
  let noDataPixels = 0;

  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (isNoDataValue(v, noDataTagValue)) {
      values[i] = Number.NaN;
      noDataPixels += 1;
    } else {
      if (Object.is(v, -0) || v === 0) {
        zeroPixels += 1;
      } else {
        validPixels += 1;
      }
      if (v < dataMin) dataMin = v;
      if (v > dataMax) dataMax = v;
    }
  }

  // Extensión geográfica exacta correspondiente a los bordes de los píxeles leídos
  const westLng = minX + col0 * resolutionXDeg;
  const eastLng = minX + col1 * resolutionXDeg;
  const northLat = maxY - row0 * resolutionYDeg;
  const southLat = maxY - row1 * resolutionYDeg;

  const readDurationMs = Math.max(
    1,
    Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0),
  );

  const result: VisualizationWindowData = {
    bandIndex,
    width: outW,
    height: outH,
    bounds: [
      [southLat, westLng],
      [northLat, eastLng],
    ],
    values,
    dataMin: Number.isFinite(dataMin) ? dataMin : null,
    dataMax: Number.isFinite(dataMax) ? dataMax : null,
    validPixels,
    zeroPixels,
    noDataPixels,
    isDownsampled,
    sourcePixelWindow: [col0, row0, col1, row1],
    readDurationMs,
  };

  putCache(cacheKey, result);
  return result;
}

/**
 * Colorea una ventana ráster previamente leída en un Canvas 2D (clasificación continua o discreta).
 * Esta operación tarda < 5 ms y no requiere relectura del GeoTIFF.
 */
export function renderWindowToOverlay(
  windowData: VisualizationWindowData,
  style: RasterLayerStyle,
): RenderedRasterOverlay {
  const spec = BIOCLIM_VARIABLES[windowData.bandIndex];
  const lut = getColorRampLut(style.rampId);

  const hasValidRange = windowData.dataMin !== null && windowData.dataMax !== null;
  const autoMin = hasValidRange ? windowData.dataMin! : 0;
  const autoMax = hasValidRange ? windowData.dataMax! : 1;

  const isManualRange =
    style.manualMin !== null &&
    style.manualMax !== null &&
    Number.isFinite(style.manualMin) &&
    Number.isFinite(style.manualMax) &&
    style.manualMax > style.manualMin;

  const displayMin = isManualRange ? style.manualMin! : autoMin;
  const displayMax = isManualRange ? style.manualMax! : autoMax;
  const span = displayMax - displayMin;

  const canvas = document.createElement('canvas');
  canvas.width = windowData.width;
  canvas.height = windowData.height;
  const ctx = canvas.getContext('2d');

  if (!ctx) {
    throw new Error('No fue posible inicializar el contexto Canvas 2D para visualizar la capa.');
  }

  const imgData = ctx.createImageData(windowData.width, windowData.height);
  const rgba = imgData.data;
  const { values } = windowData;
  const isDiscrete = style.classification === 'discrete';
  const classes = Math.max(2, Math.min(12, Math.round(style.classCount)));

  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    const px = i * 4;

    if (!Number.isFinite(v)) {
      rgba[px] = 0;
      rgba[px + 1] = 0;
      rgba[px + 2] = 0;
      rgba[px + 3] = 0;
      continue;
    }

    let t = span > 0 ? (v - displayMin) / span : 0.5;
    if (t < 0) t = 0;
    if (t > 1) t = 1;

    if (isDiscrete) {
      const bin = Math.min(classes - 1, Math.floor(t * classes));
      t = classes === 1 ? 0.5 : bin / (classes - 1);
    }

    const lutOffset = Math.round(t * 255) * 3;
    rgba[px] = lut[lutOffset];
    rgba[px + 1] = lut[lutOffset + 1];
    rgba[px + 2] = lut[lutOffset + 2];
    rgba[px + 3] = 255;
  }

  ctx.putImageData(imgData, 0, 0);

  return {
    bandIndex: windowData.bandIndex,
    spec,
    dataUrl: canvas.toDataURL('image/png'),
    bounds: windowData.bounds,
    dataMin: windowData.dataMin,
    dataMax: windowData.dataMax,
    displayMin,
    displayMax,
    isManualRange,
    isDownsampled: windowData.isDownsampled,
    validPixels: windowData.validPixels,
    zeroPixels: windowData.zeroPixels,
    noDataPixels: windowData.noDataPixels,
    readDurationMs: windowData.readDurationMs,
  };
}

/**
 * Identifica el valor EXACTO a resolución nativa (ventana 1×1, sin remuestreo ni interpolación)
 * de una o dos variables bioclimáticas en una coordenada del mapa.
 */
export async function identifyRasterValuesAtPoint(
  image: GeoTIFFImage,
  diagnostics: RasterSourceDiagnostics,
  coords: Coordinates,
  bandIndices: number[],
): Promise<RasterIdentifyResult> {
  const { bbox, width, height, resolutionXDeg, resolutionYDeg, bandCount, noDataTagValue } =
    diagnostics;
  const [minX, minY, maxX, maxY] = bbox;

  if (coords.lng < minX || coords.lng > maxX || coords.lat < minY || coords.lat > maxY) {
    return {
      status: 'out-of-bounds',
      coords,
      pixel: null,
      entries: [],
    };
  }

  const col = Math.min(width - 1, Math.max(0, Math.floor((coords.lng - minX) / resolutionXDeg)));
  const row = Math.min(height - 1, Math.max(0, Math.floor((maxY - coords.lat) / resolutionYDeg)));

  const westLng = minX + col * resolutionXDeg;
  const eastLng = westLng + resolutionXDeg;
  const northLat = maxY - row * resolutionYDeg;
  const southLat = northLat - resolutionYDeg;
  const centerLat = Number(((northLat + southLat) / 2).toFixed(6));
  const centerLng = Number(((westLng + eastLng) / 2).toFixed(6));

  const pixel: PixelGeometry = {
    col,
    row,
    center: { lat: centerLat, lng: centerLng },
    bounds: [
      [southLat, westLng],
      [northLat, eastLng],
    ],
    widthDeg: resolutionXDeg,
    heightDeg: resolutionYDeg,
    approxHeightKm: Number((resolutionYDeg * KM_PER_DEG_LAT).toFixed(3)),
    approxWidthKm: Number(
      (resolutionXDeg * KM_PER_DEG_LAT * Math.cos((centerLat * Math.PI) / 180)).toFixed(3),
    ),
  };

  const uniqueValidBands = Array.from(new Set(bandIndices)).filter(
    (idx) => idx >= 0 && idx < bandCount && idx < BIOCLIM_VARIABLES.length,
  );

  const rasters = await image.readRasters({
    window: [col, row, col + 1, row + 1],
    samples: uniqueValidBands,
    interleave: false,
  });

  const valueByBand = new Map<number, number>();
  uniqueValidBands.forEach((bandIdx, i) => {
    const arr = rasters[i] as ArrayLike<number> | undefined;
    valueByBand.set(bandIdx, arr && arr.length > 0 ? Number(arr[0]) : Number.NaN);
  });

  const entries: IdentifiedBandValue[] = bandIndices
    .filter((idx) => idx >= 0 && idx < BIOCLIM_VARIABLES.length)
    .map((bandIdx) => {
      const spec = BIOCLIM_VARIABLES[bandIdx];
      const raw = valueByBand.has(bandIdx) ? valueByBand.get(bandIdx)! : Number.NaN;
      const status = classifySingleValue(raw, noDataTagValue);
      return {
        spec,
        value: status === 'nodata' ? null : status === 'zero' ? 0 : raw,
        status,
      };
    });

  const allNoData = entries.length > 0 && entries.every((e) => e.status === 'nodata');

  return {
    status: allNoData ? 'all-nodata' : 'ok',
    coords,
    pixel,
    entries,
  };
}
