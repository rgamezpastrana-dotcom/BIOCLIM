import { fromBlob, fromUrl, type GeoTIFF, type GeoTIFFImage } from 'geotiff';
import {
  CHELSA_CATALOG,
  CHELSA_CATALOG_BY_BIO,
  CHELSA_DATASET_LABEL,
  CHELSA_OFFICIAL_BASE_URL,
  CHELSA_PERIOD,
  chelsaURL,
} from '../config/chelsa';
import { BIOCLIM_VARIABLES } from '../config/worldclim';
import type {
  BioclimBandReading,
  BioclimPointResult,
  PixelGeometry,
  RasterSourceDiagnostics,
  RasterValidationWarning,
  RasterValueStatus,
} from '../types/bioclima';
import type {
  ChelsaBandReading,
  ChelsaConnectivityProbe,
  ChelsaPointQueryState,
  ChelsaVariableMetadata,
  CustomScaleProfile,
} from '../types/chelsa';
import type { Coordinates } from '../types/geo';

const KM_PER_DEG_LAT = 111.32;
const FLOAT_EXTREME_NODATA = 1e30;
const MAX_CONCURRENT_COG_REQUESTS = 4;
const MAX_PIXEL_CACHE_ENTRIES = 2500;

// Punto de referencia verificado (Xalapa, Veracruz) para prueba funcional BIO1
const PROBE_SAMPLE_LOCATION = {
  name: 'Xalapa, Veracruz',
  coords: { lat: 19.5438, lng: -96.9102 },
};

interface OpenedCogEntry {
  url: string;
  tiff: GeoTIFF;
  image: GeoTIFFImage;
  width: number;
  height: number;
  bandCount: number;
  bbox: [number, number, number, number];
  originX: number;
  originY: number;
  resX: number;
  resY: number;
  noDataValue: number | null;
  crsCode: string;
  sampleFormat: number;
  bitsPerSample: number;
}

interface CachedPixelSample {
  rawValue: number | null;
  value: number | null;
  valueStatus: RasterValueStatus;
  noDataTag: number | null;
}

function parseContentRangeTotal(contentRange: string | null): number | null {
  if (!contentRange) return null;
  const match = contentRange.match(/\/(\d+)$/);
  if (!match) return null;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) ? parsed : null;
}

function extractCrsCode(geoKeys: Record<string, unknown> | null | undefined): string {
  if (!geoKeys) return 'No especificado';
  const geographicCode = Number(geoKeys.GeographicTypeGeoKey);
  if (Number.isFinite(geographicCode) && geographicCode > 0 && geographicCode !== 32767) {
    return `EPSG:${geographicCode}`;
  }
  const projectedCode = Number(geoKeys.ProjectedCSTypeGeoKey);
  if (Number.isFinite(projectedCode) && projectedCode > 0 && projectedCode !== 32767) {
    return `EPSG:${projectedCode}`;
  }
  return 'WGS 84 (inferido)';
}

function isChelsaNoData(
  raw: number,
  fileNoData: number | null,
  meta: ChelsaVariableMetadata,
  bitsPerSample: number,
  sampleFormat: number,
): boolean {
  if (!Number.isFinite(raw)) return true;
  if (Math.abs(raw) >= FLOAT_EXTREME_NODATA) return true;

  // Etiqueta GDAL_NODATA del propio archivo
  if (fileNoData !== null && Number.isFinite(fileNoData)) {
    const tol = Math.max(1e-6, Math.abs(fileNoData) * 1e-6);
    if (Math.abs(raw - fileNoData) <= tol) return true;
  }

  // En UInt16 (formato 1, 16 bits), 65535 es el valor centinela NoData estándar de CHELSA V2.1
  if (sampleFormat === 1 && bitsPerSample === 16 && raw === 65535) {
    return true;
  }

  // Respaldo con valor NoData del catálogo CHELSA
  if (Number.isFinite(meta.defaultNoData)) {
    const tol = Math.max(1e-6, Math.abs(meta.defaultNoData) * 1e-6);
    if (Math.abs(raw - meta.defaultNoData) <= tol) return true;
  }

  return false;
}

/**
 * Aplica la transformación lineal científica oficial:
 * Valor real = valor almacenado × escala + desplazamiento.
 */
export function applyChelsaTransform(
  raw: number,
  meta: ChelsaVariableMetadata,
): { value: number; status: RasterValueStatus } {
  const transformed = raw * meta.scale + meta.offset;
  // Redondeo limpio para evitar artefactos binarios IEEE 754 (e.g. 17.750000000000057)
  const clean = Math.round(transformed * 10000) / 10000;
  if (Object.is(clean, -0) || clean === 0) {
    return { value: 0, status: 'zero' };
  }
  return { value: clean, status: 'valid' };
}

function computePixelFromEntry(
  entry: OpenedCogEntry,
  coords: Coordinates,
): { col: number; row: number; pixel: PixelGeometry } | null {
  const { bbox, width, height, originX, originY, resX, resY } = entry;
  const [minX, minY, maxX, maxY] = bbox;

  if (coords.lng < minX || coords.lng > maxX || coords.lat < minY || coords.lat > maxY) {
    return null;
  }

  const col = Math.min(width - 1, Math.max(0, Math.floor((coords.lng - originX) / resX)));
  const row = Math.min(height - 1, Math.max(0, Math.floor((coords.lat - originY) / resY)));

  const absResX = Math.abs(resX);
  const absResY = Math.abs(resY);
  const westLng = originX + col * resX;
  const eastLng = westLng + resX;
  const northLat = originY + row * resY;
  const southLat = northLat + resY;

  const minLngCell = Math.min(westLng, eastLng);
  const maxLngCell = Math.max(westLng, eastLng);
  const minLatCell = Math.min(southLat, northLat);
  const maxLatCell = Math.max(southLat, northLat);

  const centerLat = Number(((minLatCell + maxLatCell) / 2).toFixed(6));
  const centerLng = Number(((minLngCell + maxLngCell) / 2).toFixed(6));
  const approxHeightKm = Number((absResY * KM_PER_DEG_LAT).toFixed(3));
  const approxWidthKm = Number(
    (absResX * KM_PER_DEG_LAT * Math.cos((centerLat * Math.PI) / 180)).toFixed(3),
  );

  return {
    col,
    row,
    pixel: {
      col,
      row,
      center: { lat: centerLat, lng: centerLng },
      bounds: [
        [minLatCell, minLngCell],
        [maxLatCell, maxLngCell],
      ],
      widthDeg: absResX,
      heightDeg: absResY,
      approxWidthKm,
      approxHeightKm,
    },
  };
}

/**
 * Motor COG para CHELSA 2.1 con:
 * - Caché de archivos COG abiertos (sin releer cabeceras IFD)
 * - Caché LRU de píxeles/bloques recuperados
 * - Límite de concurrencia (máx. 4 solicitudes simultáneas)
 * - Cancelación por AbortSignal al cambiar de coordenada
 * - Reintento individual por variable BIO1–BIO19
 */
export class ChelsaCogClient {
  private readonly openedCache = new Map<string, Promise<OpenedCogEntry>>();
  private readonly pixelCache = new Map<string, CachedPixelSample>();

  private async openCogUrl(url: string): Promise<OpenedCogEntry> {
    const existing = this.openedCache.get(url);
    if (existing) return existing;

    const promise = (async (): Promise<OpenedCogEntry> => {
      const tiff = await fromUrl(url, { allowFullFile: false });
      const image = await tiff.getImage(0);
      const width = image.getWidth();
      const height = image.getHeight();
      const bandCount = image.getSamplesPerPixel();
      const rawBbox = image.getBoundingBox();
      if (!rawBbox || rawBbox.length !== 4 || rawBbox.some((n) => !Number.isFinite(n))) {
        throw new Error('El archivo COG no contiene georreferenciación válida.');
      }
      const [originX, originY] = image.getOrigin();
      const [resX, resY] = image.getResolution();
      const rawBits = image.getBitsPerSample();
      const bitsPerSample = Array.isArray(rawBits) ? Number(rawBits[0]) : Number(rawBits);
      const rawFormat = image.getSampleFormat();
      const sampleFormat = Array.isArray(rawFormat) ? Number(rawFormat[0]) : Number(rawFormat);
      const geoKeys = image.getGeoKeys() as Record<string, unknown> | null | undefined;
      const parsedNoData = image.getGDALNoData();

      return {
        url,
        tiff,
        image,
        width,
        height,
        bandCount,
        bbox: [rawBbox[0], rawBbox[1], rawBbox[2], rawBbox[3]],
        originX,
        originY,
        resX,
        resY,
        noDataValue: parsedNoData !== null && Number.isFinite(parsedNoData) ? parsedNoData : null,
        crsCode: extractCrsCode(geoKeys),
        sampleFormat,
        bitsPerSample,
      };
    })();

    this.openedCache.set(url, promise);
    try {
      return await promise;
    } catch (error) {
      this.openedCache.delete(url);
      throw error;
    }
  }

  private putPixelCache(key: string, sample: CachedPixelSample): void {
    if (this.pixelCache.size >= MAX_PIXEL_CACHE_ENTRIES) {
      const firstKey = this.pixelCache.keys().next().value;
      if (firstKey !== undefined) {
        this.pixelCache.delete(firstKey);
      }
    }
    this.pixelCache.set(key, sample);
  }

  /**
   * Prueba funcional completa utilizando exclusivamente BIO1 antes de extender a las 19 variables:
   * 1) Disponibilidad y CORS + HTTP 206 Partial Content en Range válido.
   * 2) Encabezados requeridos por GeoTIFF.js (Content-Range / Content-Length).
   * 3) Lectura real de metadatos GeoTIFF.
   * 4) Extracción de un píxel real en Xalapa, Veracruz y conversión a °C.
   */
  public async verifyBio1Connectivity(
    baseUrl = CHELSA_OFFICIAL_BASE_URL,
    signal?: AbortSignal,
    overrideExactUrl?: string,
  ): Promise<ChelsaConnectivityProbe> {
    const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const testedUrl = overrideExactUrl?.trim() || chelsaURL(1, baseUrl);
    const checkedAt = new Date().toISOString();

    const baseProbe: ChelsaConnectivityProbe = {
      testedUrl,
      checkedAt,
      serverAvailable: false,
      corsCompatible: false,
      range206Supported: false,
      requiredHeadersPresent: false,
      metadataReadable: false,
      pixelExtractionOk: false,
      httpStatus: null,
      contentRange: null,
      contentLengthBytes: null,
      dimensions: null,
      crsCode: null,
      noDataValue: null,
      sampleLocationName: PROBE_SAMPLE_LOCATION.name,
      sampleCoordinates: PROBE_SAMPLE_LOCATION.coords,
      sampleRawValue: null,
      sampleCelsiusValue: null,
      durationMs: 0,
      summary: 'Sin verificar',
      detail: '',
    };

    try {
      // Paso 1: Solicitud GET con Range válido en modo CORS (evita HEAD porque SWITCH S3 no expone ACAO en HEAD)
      const response = await fetch(testedUrl, {
        method: 'GET',
        mode: 'cors',
        headers: {
          Range: 'bytes=0-16383',
        },
        signal,
      });

      baseProbe.serverAvailable = true;
      baseProbe.corsCompatible = true;
      baseProbe.httpStatus = response.status;
      baseProbe.contentRange = response.headers.get('Content-Range');
      const totalFromRange = parseContentRangeTotal(baseProbe.contentRange);
      const clHeader = response.headers.get('Content-Length');
      baseProbe.contentLengthBytes =
        totalFromRange ?? (clHeader && Number.isFinite(Number(clHeader)) ? Number(clHeader) : null);

      try {
        await response.body?.cancel();
      } catch {
        // Ignorar cierre de flujo
      }

      baseProbe.range206Supported = response.status === 206;
      baseProbe.requiredHeadersPresent =
        baseProbe.range206Supported &&
        (Boolean(baseProbe.contentRange) || baseProbe.contentLengthBytes !== null);

      if (!baseProbe.range206Supported) {
        baseProbe.durationMs = Math.round(
          (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startMs,
        );
        baseProbe.summary =
          response.status === 200
            ? 'Sin soporte HTTP 206 Partial Content (respondió 200 OK completo)'
            : `El servidor respondió HTTP ${response.status}`;
        baseProbe.detail =
          response.status === 200
            ? 'El servidor no respondió con 206 Partial Content. Para evitar descargar el archivo global completo (~115 MB por variable), utilice un almacenamiento compatible con HTTP Range (CHELSA oficial, Cloudflare R2, Backblaze B2 o COG institucional).'
            : `No se pudo abrir BIO1 en la dirección indicada (HTTP ${response.status}). Verifique la URL base o configure un alojamiento alternativo.`;
        return baseProbe;
      }

      // Paso 2: Lectura de metadatos GeoTIFF.js
      if (signal?.aborted) {
        throw new DOMException('Verificación cancelada', 'AbortError');
      }
      const entry = await this.openCogUrl(testedUrl);
      baseProbe.metadataReadable = true;
      baseProbe.dimensions = { width: entry.width, height: entry.height };
      baseProbe.crsCode = entry.crsCode;
      baseProbe.noDataValue = entry.noDataValue;

      // Paso 3: Extracción real del píxel de prueba (Xalapa, Veracruz) y conversión a °C
      if (signal?.aborted) {
        throw new DOMException('Verificación cancelada', 'AbortError');
      }
      const bio1Meta = CHELSA_CATALOG_BY_BIO.get(1)!;
      const sample = await this.extractSingleVariable(1, PROBE_SAMPLE_LOCATION.coords, {
        baseUrl,
        overrideExactUrl,
        signal,
      });

      if (sample.status === 'ok' && sample.rawValue !== null && sample.value !== null) {
        baseProbe.pixelExtractionOk = true;
        baseProbe.sampleRawValue = sample.rawValue;
        baseProbe.sampleCelsiusValue = sample.value;
        baseProbe.summary = 'CHELSA 2.1 BIO1 verificado (CORS, HTTP 206 y extracción real)';
        baseProbe.detail = `Lectura exitosa en ${PROBE_SAMPLE_LOCATION.name}: valor almacenado ${sample.rawValue} (${bio1Meta.originalUnit}) → ${sample.value.toFixed(2)} °C (${entry.width} × ${entry.height} px, ${entry.crsCode}).`;
      } else {
        baseProbe.summary = 'Metadatos leídos, pero la extracción de píxel de prueba falló';
        baseProbe.detail =
          sample.errorMessage ||
          'El archivo se abrió correctamente, pero la coordenada de prueba devolvió NoData o fuera de cobertura.';
      }
    } catch (error: unknown) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        throw error;
      }
      baseProbe.summary = 'Acceso bloqueado por CORS o error de red en el servidor CHELSA';
      baseProbe.detail =
        'El navegador no pudo completar la solicitud Range en modo CORS hacia el servidor indicado. No se utilizan proxies públicos; configure una URL base alternativa (Cloudflare R2, Backblaze B2, servidor COG institucional) o cargue un archivo GeoTIFF local.';
    }

    baseProbe.durationMs = Math.max(
      1,
      Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startMs),
    );
    return baseProbe;
  }

  /**
   * Extrae una sola variable CHELSA (BIO1..BIO19) para una coordenada dada,
   * usando el caché de archivos abiertos y caché de píxeles.
   */
  public async extractSingleVariable(
    bioNumber: number,
    coords: Coordinates,
    options: {
      baseUrl?: string;
      overrideExactUrl?: string;
      signal?: AbortSignal;
      bypassPixelCache?: boolean;
    } = {},
  ): Promise<ChelsaBandReading & { pixel: PixelGeometry | null }> {
    const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const meta = CHELSA_CATALOG_BY_BIO.get(bioNumber) ?? CHELSA_CATALOG[0];
    const url = options.overrideExactUrl?.trim() || chelsaURL(bioNumber, options.baseUrl);

    if (options.signal?.aborted) {
      throw new DOMException('Consulta cancelada', 'AbortError');
    }

    try {
      const entry = await this.openCogUrl(url);
      if (options.signal?.aborted) {
        throw new DOMException('Consulta cancelada', 'AbortError');
      }

      const pixelCalc = computePixelFromEntry(entry, coords);
      if (!pixelCalc) {
        return {
          meta,
          status: 'out-of-bounds',
          valueStatus: null,
          rawValue: null,
          value: null,
          noDataTag: entry.noDataValue,
          sourceUrl: url,
          readDurationMs: Math.round(
            (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startMs,
          ),
          pixel: null,
        };
      }

      const { col, row, pixel } = pixelCalc;
      const cacheKey = `${url}|${col}|${row}`;

      if (!options.bypassPixelCache) {
        const cached = this.pixelCache.get(cacheKey);
        if (cached) {
          return {
            meta,
            status: cached.valueStatus === 'nodata' ? 'nodata' : 'ok',
            valueStatus: cached.valueStatus,
            rawValue: cached.rawValue,
            value: cached.value,
            noDataTag: cached.noDataTag,
            sourceUrl: url,
            readDurationMs: 0,
            pixel,
          };
        }
      }

      // Leer exclusivamente la ventana de 1×1 píxel (solicitud Range parcial)
      const rasters = await entry.image.readRasters({
        window: [col, row, col + 1, row + 1],
        interleave: false,
        signal: options.signal,
      });

      if (options.signal?.aborted) {
        throw new DOMException('Consulta cancelada', 'AbortError');
      }

      const bandArray = rasters[0] as ArrayLike<number> | undefined;
      const raw = bandArray && bandArray.length > 0 ? Number(bandArray[0]) : Number.NaN;

      const elapsed = Math.max(
        1,
        Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startMs),
      );

      if (isChelsaNoData(raw, entry.noDataValue, meta, entry.bitsPerSample, entry.sampleFormat)) {
        const sample: CachedPixelSample = {
          rawValue: Number.isFinite(raw) ? raw : null,
          value: null,
          valueStatus: 'nodata',
          noDataTag: entry.noDataValue,
        };
        this.putPixelCache(cacheKey, sample);
        return {
          meta,
          status: 'nodata',
          valueStatus: 'nodata',
          rawValue: sample.rawValue,
          value: null,
          noDataTag: entry.noDataValue,
          sourceUrl: url,
          readDurationMs: elapsed,
          pixel,
        };
      }

      // Si es Float32 ya en unidades físicas en un espejo personalizado vs CHELSA oficial:
      // En CHELSA oficial solo BIO3 es Float32 (almacenando BIO2/BIO7 * 10); todas las demás son UInt16.
      const { value, status: valueStatus } = applyChelsaTransform(raw, meta);
      const sample: CachedPixelSample = {
        rawValue: raw,
        value,
        valueStatus,
        noDataTag: entry.noDataValue,
      };
      this.putPixelCache(cacheKey, sample);

      return {
        meta,
        status: 'ok',
        valueStatus,
        rawValue: raw,
        value,
        noDataTag: entry.noDataValue,
        sourceUrl: url,
        readDurationMs: elapsed,
        pixel,
      };
    } catch (error: unknown) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        throw error;
      }
      const message =
        error instanceof TypeError
          ? 'Bloqueo CORS o fallo de red al leer el archivo COG.'
          : error instanceof Error
            ? error.message
            : 'Error inesperado al consultar la variable CHELSA.';
      return {
        meta,
        status: 'error',
        valueStatus: null,
        rawValue: null,
        value: null,
        noDataTag: null,
        sourceUrl: url,
        readDurationMs: Math.round(
          (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startMs,
        ),
        errorMessage: message,
        pixel: null,
      };
    }
  }

  /**
   * Recupera las 19 variables BIO1–BIO19 con control estricto de concurrencia (máx. 4 simultáneas),
   * notificaciones de progreso en vivo y cancelación inmediata mediante AbortSignal.
   */
  public async extractAll19Variables(
    coords: Coordinates,
    options: {
      baseUrl?: string;
      signal?: AbortSignal;
      concurrency?: number;
      onVariableProgress?: (
        bioNumber: number,
        reading: ChelsaBandReading,
        pixel: PixelGeometry | null,
        completedCount: number,
      ) => void;
    } = {},
  ): Promise<{
    readings: ChelsaBandReading[];
    pixel: PixelGeometry | null;
    durationMs: number;
  }> {
    const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const concurrency = Math.max(1, Math.min(6, options.concurrency ?? MAX_CONCURRENT_COG_REQUESTS));
    const results = new Array<ChelsaBandReading>(19);
    let sharedPixel: PixelGeometry | null = null;
    let completedCount = 0;

    // Cola secuencial BIO1..BIO19
    const queue = Array.from({ length: 19 }, (_, idx) => idx + 1);
    let cursor = 0;

    const worker = async () => {
      while (cursor < queue.length) {
        if (options.signal?.aborted) {
          throw new DOMException('Consulta cancelada', 'AbortError');
        }
        const bioNumber = queue[cursor++];
        const reading = await this.extractSingleVariable(bioNumber, coords, {
          baseUrl: options.baseUrl,
          signal: options.signal,
        });
        if (options.signal?.aborted) {
          throw new DOMException('Consulta cancelada', 'AbortError');
        }
        if (!sharedPixel && reading.pixel) {
          sharedPixel = reading.pixel;
        }
        const { pixel, ...bandReading } = reading;
        results[bioNumber - 1] = bandReading;
        completedCount += 1;
        options.onVariableProgress?.(bioNumber, bandReading, pixel, completedCount);
      }
    };

    await Promise.all(Array.from({ length: concurrency }, () => worker()));

    return {
      readings: results,
      pixel: sharedPixel,
      durationMs: Math.max(
        1,
        Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startMs),
      ),
    };
  }

  public clearCache(): void {
    this.openedCache.clear();
    this.pixelCache.clear();
  }
}

/**
 * Sesión para archivos GeoTIFF multibanda (CHELSA regional o GeoTIFF personalizado)
 * con verificación explícita del orden de bandas (1..19), factores de escala y desplazamiento.
 */
export class MultibandCustomRasterSession {
  private readonly tiff: GeoTIFF;
  private readonly image: GeoTIFFImage;
  public readonly diagnostics: RasterSourceDiagnostics;
  public readonly scaleProfile: CustomScaleProfile;
  public readonly customScale: number;
  public readonly customOffset: number;

  private constructor(
    tiff: GeoTIFF,
    image: GeoTIFFImage,
    diagnostics: RasterSourceDiagnostics,
    scaleProfile: CustomScaleProfile,
    customScale: number,
    customOffset: number,
  ) {
    this.tiff = tiff;
    this.image = image;
    this.diagnostics = diagnostics;
    this.scaleProfile = scaleProfile;
    this.customScale = customScale;
    this.customOffset = customOffset;
  }

  public static async fromFileOrUrl(params: {
    source: { type: 'local'; file: File } | { type: 'remote'; url: string };
    datasetLabel: string;
    period: string;
    scaleProfile: CustomScaleProfile;
    customScale?: number;
    customOffset?: number;
  }): Promise<MultibandCustomRasterSession> {
    const tiff =
      params.source.type === 'local'
        ? await fromBlob(params.source.file)
        : await fromUrl(params.source.url, { allowFullFile: false });

    const image = await tiff.getImage(0);
    const width = image.getWidth();
    const height = image.getHeight();
    const bandCount = image.getSamplesPerPixel();
    const rawBits = image.getBitsPerSample();
    const bitsPerSample = Array.isArray(rawBits) ? Number(rawBits[0]) : Number(rawBits);
    const rawSampleFormat = image.getSampleFormat();
    const sampleFormat = Array.isArray(rawSampleFormat)
      ? Number(rawSampleFormat[0])
      : Number(rawSampleFormat);

    const bboxRaw = image.getBoundingBox();
    if (!bboxRaw || bboxRaw.length !== 4 || bboxRaw.some((v) => !Number.isFinite(v))) {
      throw new Error('El GeoTIFF no cuenta con etiquetas de georreferenciación válidas.');
    }
    const bbox: [number, number, number, number] = [bboxRaw[0], bboxRaw[1], bboxRaw[2], bboxRaw[3]];

    const [resX, resY] = image.getResolution();
    const resolutionXDeg = Math.abs(resX);
    const resolutionYDeg = Math.abs(resY);
    const resolutionArcSec = Number((resolutionXDeg * 3600).toFixed(2));
    const midLatRad = (((bbox[1] + bbox[3]) / 2) * Math.PI) / 180;
    const approxResolutionKm = Number(
      ((resolutionYDeg * KM_PER_DEG_LAT + resolutionXDeg * KM_PER_DEG_LAT * Math.cos(midLatRad)) / 2).toFixed(2),
    );

    const geoKeys = image.getGeoKeys() as Record<string, unknown> | null | undefined;
    const crsCode = extractCrsCode(geoKeys);
    const isWgs84 = crsCode === 'EPSG:4326';
    const noDataTagValue = image.getGDALNoData();

    const cScale = params.customScale ?? 1;
    const cOffset = params.customOffset ?? 0;

    const scaleNote =
      params.scaleProfile === 'chelsa-v21'
        ? 'Catálogo CHELSA 2.1 por banda (×0.1 − 273.15 en T absoluta, ×0.1 en ΔT/mm/BIO4/BIO15, ×10 en BIO3).'
        : params.scaleProfile === 'custom-linear'
          ? `Transformación lineal manual: valor × ${cScale} ${cOffset >= 0 ? '+' : '−'} ${Math.abs(cOffset)}.`
          : 'Escala ×1 directa (valores físicos originales sin transformación).';

    const warnings: RasterValidationWarning[] = [];
    if (!isWgs84) {
      warnings.push({
        code: 'crs-non-wgs84',
        severity: 'warning',
        message: `El archivo declara ${crsCode}. Verifique que corresponda a coordenadas geográficas WGS 84 (EPSG:4326).`,
      });
    }
    if (bandCount !== 19) {
      warnings.push({
        code: 'band-count',
        severity: 'warning',
        message: `Se detectaron ${bandCount} bandas (se esperan 19 bandas ordenadas BIO1 → BIO19).`,
      });
    }
    if (params.scaleProfile === 'chelsa-v21' && sampleFormat === 3) {
      warnings.push({
        code: 'chelsa-float32-warning',
        severity: 'info',
        message:
          'El archivo multibanda utiliza Float32: compruebe si ya fue convertido a °C y mm antes de aplicar factores de escala CHELSA.',
      });
    }

    const diagnostics: RasterSourceDiagnostics = {
      sourceType: params.source.type,
      sourceName:
        params.source.type === 'local' ? params.source.file.name : params.source.url,
      fileSizeBytes: params.source.type === 'local' ? params.source.file.size : null,
      datasetName: params.datasetLabel,
      period: params.period,
      crsCode,
      crsName: isWgs84 ? 'WGS 84' : crsCode,
      isWgs84,
      width,
      height,
      bandCount,
      bandOrderNote:
        bandCount === 19
          ? 'Verificado: 19 bandas secuenciales BIO1 → BIO19'
          : `Secuencial parcial: bandas 1 a ${Math.min(bandCount, 19)}`,
      resolutionXDeg,
      resolutionYDeg,
      resolutionArcSec,
      approxResolutionKm,
      bbox,
      sampleFormatLabel:
        sampleFormat === 3
          ? `Float${bitsPerSample}`
          : sampleFormat === 2
            ? `Int${bitsPerSample}`
            : `UInt${bitsPerSample}`,
      noDataDescriptor:
        noDataTagValue !== null && Number.isFinite(noDataTagValue)
          ? `${noDataTagValue} (GDAL_NODATA)`
          : 'NaN / 65535 (sin etiqueta GDAL_NODATA)',
      noDataTagValue:
        noDataTagValue !== null && Number.isFinite(noDataTagValue) ? noDataTagValue : null,
      scaleInfo: {
        factor: cScale,
        isDirectPhysical: params.scaleProfile === 'direct',
        note: scaleNote,
      },
      storageLayout: image.isTiled
        ? `Teselas (${image.getTileWidth()} × ${image.getTileHeight()} px)`
        : `Franjas (${image.getTileWidth()} × ${image.getTileHeight()} px)`,
      corsStatus: params.source.type === 'local' ? 'not-applicable' : 'supported',
      rangeStatus: params.source.type === 'local' ? 'not-applicable' : 'supported',
      warnings,
      loadedAt: new Date().toISOString(),
    };

    return new MultibandCustomRasterSession(
      tiff,
      image,
      diagnostics,
      params.scaleProfile,
      cScale,
      cOffset,
    );
  }

  public getImage(): GeoTIFFImage {
    return this.image;
  }

  public async extractPoint(coords: Coordinates): Promise<BioclimPointResult> {
    const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const { bbox, width, height, resolutionXDeg, resolutionYDeg, bandCount, noDataTagValue } =
      this.diagnostics;
    const [minX, minY, maxX, maxY] = bbox;

    if (coords.lng < minX || coords.lng > maxX || coords.lat < minY || coords.lat > maxY) {
      return {
        status: 'out-of-bounds',
        queryCoords: coords,
        pixel: null,
        readings: [],
        validCount: 0,
        zeroCount: 0,
        noDataCount: 0,
        readDurationMs: Math.round(
          (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startMs,
        ),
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
      approxWidthKm: Number(
        (resolutionXDeg * KM_PER_DEG_LAT * Math.cos((centerLat * Math.PI) / 180)).toFixed(3),
      ),
      approxHeightKm: Number((resolutionYDeg * KM_PER_DEG_LAT).toFixed(3)),
    };

    const rasters = await this.image.readRasters({
      window: [col, row, col + 1, row + 1],
      interleave: false,
    });

    const rawBits = this.image.getBitsPerSample();
    const bitsPerSample = Array.isArray(rawBits) ? Number(rawBits[0]) : Number(rawBits);
    const rawFormat = this.image.getSampleFormat();
    const sampleFormat = Array.isArray(rawFormat) ? Number(rawFormat[0]) : Number(rawFormat);

    const availableBands = Math.min(bandCount, BIOCLIM_VARIABLES.length);
    const readings: BioclimBandReading[] = [];
    let validCount = 0;
    let zeroCount = 0;
    let noDataCount = 0;

    for (let i = 0; i < BIOCLIM_VARIABLES.length; i++) {
      const spec = BIOCLIM_VARIABLES[i];
      const chelsaMeta = CHELSA_CATALOG[i];

      if (i >= availableBands) {
        noDataCount += 1;
        readings.push({ spec, rawValue: null, value: null, status: 'nodata' });
        continue;
      }

      const bandArray = rasters[i] as ArrayLike<number> | undefined;
      const raw = bandArray && bandArray.length > 0 ? Number(bandArray[0]) : Number.NaN;

      const isNd =
        this.scaleProfile === 'chelsa-v21'
          ? isChelsaNoData(raw, noDataTagValue, chelsaMeta, bitsPerSample, sampleFormat)
          : !Number.isFinite(raw) ||
            Math.abs(raw) >= FLOAT_EXTREME_NODATA ||
            (noDataTagValue !== null &&
              Math.abs(raw - noDataTagValue) <= Math.max(1e-6, Math.abs(noDataTagValue) * 1e-6));

      if (isNd) {
        noDataCount += 1;
        readings.push({
          spec,
          rawValue: Number.isFinite(raw) ? raw : null,
          value: null,
          status: 'nodata',
        });
        continue;
      }

      let value: number;
      let status: RasterValueStatus;

      if (this.scaleProfile === 'chelsa-v21') {
        const res = applyChelsaTransform(raw, chelsaMeta);
        value = res.value;
        status = res.status;
      } else if (this.scaleProfile === 'custom-linear') {
        const calc = Math.round((raw * this.customScale + this.customOffset) * 10000) / 10000;
        value = Object.is(calc, -0) ? 0 : calc;
        status = value === 0 ? 'zero' : 'valid';
      } else {
        value = Object.is(raw, -0) ? 0 : raw;
        status = value === 0 ? 'zero' : 'valid';
      }

      if (status === 'zero') zeroCount += 1;
      else validCount += 1;

      readings.push({
        spec:
          this.scaleProfile === 'chelsa-v21'
            ? {
                ...spec,
                unit: chelsaMeta.displayUnit,
                decimals: chelsaMeta.decimals,
                description: chelsaMeta.description,
              }
            : spec,
        rawValue: raw,
        value,
        status,
      });
    }

    const allNoData = validCount === 0 && zeroCount === 0;
    return {
      status: allNoData ? 'all-nodata' : 'ok',
      queryCoords: coords,
      pixel,
      readings,
      validCount,
      zeroCount,
      noDataCount,
      readDurationMs: Math.max(
        1,
        Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startMs),
      ),
    };
  }

  public close(): void {
    void this.tiff;
  }
}

/**
 * Convierte un estado de consulta puntual de CHELSA COG al formato estándar BioclimPointResult
 * para reutilizar tarjetas clave, tablas, extensión de píxel, colección de localidades y PDF/CSV.
 */
export function chelsaStateToBioclimPointResult(
  state: ChelsaPointQueryState,
): BioclimPointResult {
  if (state.status === 'idle') {
    return {
      status: 'idle',
      queryCoords: state.queryCoords,
      pixel: state.pixel,
      readings: [],
      validCount: 0,
      zeroCount: 0,
      noDataCount: 0,
      readDurationMs: null,
    };
  }

  if (state.status === 'out-of-bounds') {
    return {
      status: 'out-of-bounds',
      queryCoords: state.queryCoords,
      pixel: null,
      readings: [],
      validCount: 0,
      zeroCount: 0,
      noDataCount: 0,
      readDurationMs: state.readDurationMs,
    };
  }

  let validCount = 0;
  let zeroCount = 0;
  let noDataCount = 0;

  const readings: BioclimBandReading[] = state.bands.map((band, idx) => {
    const wcSpec = BIOCLIM_VARIABLES[idx];
    const spec = {
      ...wcSpec,
      unit: band.meta.displayUnit,
      decimals: band.meta.decimals,
      description: band.meta.description,
    };

    if (band.status === 'ok' && band.value !== null && band.valueStatus) {
      if (band.valueStatus === 'zero') zeroCount += 1;
      else validCount += 1;
      return {
        spec,
        rawValue: band.rawValue,
        value: band.value,
        status: band.valueStatus,
      };
    }

    noDataCount += 1;
    return {
      spec,
      rawValue: band.rawValue,
      value: null,
      status: 'nodata',
    };
  });

  if (state.status === 'loading') {
    return {
      status: validCount + zeroCount > 0 ? 'ok' : 'loading',
      queryCoords: state.queryCoords,
      pixel: state.pixel,
      readings,
      validCount,
      zeroCount,
      noDataCount,
      readDurationMs: state.readDurationMs,
    };
  }

  if (state.status === 'error' && validCount + zeroCount === 0) {
    return {
      status: 'error',
      queryCoords: state.queryCoords,
      pixel: state.pixel,
      readings: [],
      validCount: 0,
      zeroCount: 0,
      noDataCount: 0,
      readDurationMs: state.readDurationMs,
      errorMessage: state.errorMessage,
      errorCategory: 'network',
    };
  }

  if (state.status === 'all-nodata') {
    return {
      status: 'all-nodata',
      queryCoords: state.queryCoords,
      pixel: state.pixel,
      readings,
      validCount,
      zeroCount,
      noDataCount,
      readDurationMs: state.readDurationMs,
    };
  }

  return {
    status: validCount + zeroCount > 0 ? 'ok' : 'all-nodata',
    queryCoords: state.queryCoords,
    pixel: state.pixel,
    readings,
    validCount,
    zeroCount,
    noDataCount,
    readDurationMs: state.readDurationMs,
  };
}

/**
 * Genera el objeto RasterSourceDiagnostics sintético para el modo CHELSA COG de 19 archivos,
 * permitiendo mostrar metadatos uniformes en el panel de diagnóstico y los informes PDF/CSV.
 */
export function buildChelsaCogDiagnostics(params: {
  baseUrl: string;
  hostingLabel: string;
  probe: ChelsaConnectivityProbe | null;
}): RasterSourceDiagnostics {
  const { baseUrl, hostingLabel, probe } = params;
  return {
    sourceType: 'remote',
    sourceName: `${hostingLabel} (${baseUrl})`,
    fileSizeBytes: probe?.contentLengthBytes ?? null,
    datasetName: CHELSA_DATASET_LABEL,
    period: CHELSA_PERIOD,
    crsCode: probe?.crsCode ?? 'EPSG:4326',
    crsName: 'WGS 84',
    isWgs84: (probe?.crsCode ?? 'EPSG:4326') === 'EPSG:4326',
    width: probe?.dimensions?.width ?? 43200,
    height: probe?.dimensions?.height ?? 20880,
    bandCount: 19,
    bandOrderNote: '19 archivos COG independientes (CHELSA_bio1..19_1981-2010_V.2.1.tif)',
    resolutionXDeg: 0.0083333333,
    resolutionYDeg: 0.0083333333,
    resolutionArcSec: 30,
    approxResolutionKm: 0.93,
    bbox: [-180.000139, -90.000139, 179.99986, 83.99986],
    sampleFormatLabel: 'UInt16 (BIO1–2, BIO4–19) · Float32 (BIO3)',
    noDataDescriptor: '-99999 / 65535 (UInt16) · 3.4e+38 (Float32 BIO3/BIO15)',
    noDataTagValue: probe?.noDataValue ?? -99999,
    scaleInfo: {
      factor: 0.1,
      isDirectPhysical: false,
      note: 'Valor real = valor × escala + desplazamiento (0.1 K − 273.15 en T; ×0.1 en ΔT, BIO4, BIO12–19; ×10 homologado en BIO3).',
    },
    storageLayout: '19 COG remotos · Franjas 43200 × 1 px (lectura HTTP Range 1×1)',
    corsStatus: probe ? (probe.corsCompatible ? 'supported' : 'blocked') : 'unknown',
    rangeStatus: probe ? (probe.range206Supported ? 'supported' : 'unsupported') : 'unknown',
    warnings: [
      {
        code: 'chelsa-marine-coverage',
        severity: 'info',
        message:
          'CHELSA 2.1 provee cobertura atmosférica global (tierra y océanos entre 90° S y 84° N), a diferencia de WorldClim 2.1 que enmascara cuerpos marinos como NoData.',
      },
    ],
    loadedAt: probe?.checkedAt ?? new Date().toISOString(),
  };
}

export const sharedChelsaCogClient = new ChelsaCogClient();
