import { fromBlob, fromUrl, type GeoTIFF, type GeoTIFFImage } from 'geotiff';
import {
  BIOCLIM_VARIABLES,
  WORLDCLIM_DATASET_LABEL,
  WORLDCLIM_PERIOD,
} from '../config/worldclim';
import type {
  BioclimBandReading,
  BioclimPointResult,
  PixelGeometry,
  RasterScaleInfo,
  RasterSourceDiagnostics,
  RasterValidationWarning,
  RasterValueStatus,
  RemoteProbeDiagnostics,
  RemoteProtocolStatus,
} from '../types/bioclima';
import type { Coordinates } from '../types/geo';

const KM_PER_DEG_LAT = 111.32;
const FLOAT32_EXTREME_NODATA_THRESHOLD = 1e30;

function describeSampleFormat(sampleFormat: number, bitsPerSample: number): string {
  switch (sampleFormat) {
    case 3:
      return `Float${bitsPerSample} (${bitsPerSample} bits, punto flotante)`;
    case 2:
      return `Int${bitsPerSample} (${bitsPerSample} bits, entero con signo)`;
    case 1:
      return `UInt${bitsPerSample} (${bitsPerSample} bits, entero sin signo)`;
    default:
      return `Formato ${sampleFormat} (${bitsPerSample} bits)`;
  }
}

function parseContentRangeTotal(contentRange: string | null): number | null {
  if (!contentRange) return null;
  const match = contentRange.match(/\/(\d+)$/);
  if (!match) return null;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) ? parsed : null;
}

function extractCrsInfo(geoKeys: Record<string, unknown> | null | undefined): {
  crsCode: string;
  crsName: string;
  isWgs84: boolean;
} {
  if (!geoKeys) {
    return {
      crsCode: 'No especificado',
      crsName: 'Sin etiquetas GeoKeys',
      isWgs84: false,
    };
  }

  const projectedCode = Number(geoKeys.ProjectedCSTypeGeoKey);
  const geographicCode = Number(geoKeys.GeographicTypeGeoKey);
  const citation =
    (typeof geoKeys.PCSCitationGeoKey === 'string' && geoKeys.PCSCitationGeoKey) ||
    (typeof geoKeys.GeogCitationGeoKey === 'string' && geoKeys.GeogCitationGeoKey) ||
    (typeof geoKeys.GTCitationGeoKey === 'string' && geoKeys.GTCitationGeoKey) ||
    '';

  if (Number.isFinite(projectedCode) && projectedCode > 0 && projectedCode !== 32767) {
    return {
      crsCode: `EPSG:${projectedCode}`,
      crsName: citation || `SRC proyectado ${projectedCode}`,
      isWgs84: false,
    };
  }

  if (Number.isFinite(geographicCode) && geographicCode > 0 && geographicCode !== 32767) {
    const isWgs84 = geographicCode === 4326;
    return {
      crsCode: `EPSG:${geographicCode}`,
      crsName: citation || (isWgs84 ? 'WGS 84' : `SRC geográfico ${geographicCode}`),
      isWgs84,
    };
  }

  const looksWgs84 = /wgs\s*84/i.test(citation);
  return {
    crsCode: looksWgs84 ? 'EPSG:4326' : 'Personalizado',
    crsName: citation || 'No declarado en cabecera',
    isWgs84: looksWgs84,
  };
}

function detectScaleInfo(sampleFormat: number, bitsPerSample: number): RasterScaleInfo {
  if (sampleFormat === 3) {
    return {
      factor: 1,
      isDirectPhysical: true,
      note: 'Escala ×1 (valores físicos directos en °C y mm propios de WorldClim 2.1 Float32).',
    };
  }

  return {
    factor: 1,
    isDirectPhysical: false,
    note: `Tipo entero (${bitsPerSample} bits) detectado: se muestran los valores originales sin alterar ni aplicar factores asumidos.`,
  };
}

function classifyRasterValue(
  value: number,
  noDataTagValue: number | null,
): RasterValueStatus {
  if (!Number.isFinite(value)) {
    return 'nodata';
  }

  if (Math.abs(value) >= FLOAT32_EXTREME_NODATA_THRESHOLD) {
    return 'nodata';
  }

  if (noDataTagValue !== null && Number.isFinite(noDataTagValue)) {
    const tolerance = Math.max(1e-6, Math.abs(noDataTagValue) * 1e-6);
    if (Math.abs(value - noDataTagValue) <= tolerance) {
      return 'nodata';
    }
  }

  if (Object.is(value, -0) || value === 0) {
    return 'zero';
  }

  return 'valid';
}

function parseRawNoDataTag(image: GeoTIFFImage): {
  noDataTagValue: number | null;
  noDataDescriptor: string;
} {
  const fd = image.getFileDirectory() as unknown as Record<string, unknown>;
  const rawTag = fd?.GDAL_NODATA;
  const parsedFromLib = image.getGDALNoData();

  if (typeof rawTag === 'string' && rawTag.trim().length > 0) {
    const cleaned = rawTag.replace(/\0/g, '').trim();
    if (/^nan$/i.test(cleaned)) {
      return {
        noDataTagValue: null,
        noDataDescriptor: 'NaN (etiqueta GDAL_NODATA)',
      };
    }
    const numeric = Number(cleaned);
    if (Number.isFinite(numeric)) {
      return {
        noDataTagValue: numeric,
        noDataDescriptor: `${cleaned} (etiqueta GDAL_NODATA)`,
      };
    }
  }

  if (parsedFromLib !== null && Number.isFinite(parsedFromLib)) {
    return {
      noDataTagValue: parsedFromLib,
      noDataDescriptor: `${parsedFromLib} (GDAL_NODATA)`,
    };
  }

  return {
    noDataTagValue: null,
    noDataDescriptor: 'NaN (IEEE 754) / valores extremos flotantes (sin etiqueta GDAL_NODATA)',
  };
}

/**
 * Verifica en tiempo real desde el navegador si una URL GeoTIFF remota permite
 * lectura cross-origin (CORS) y solicitudes parciales HTTP Range (206 Partial Content).
 */
export async function probeRemoteGeoTiffSource(
  url: string,
  signal?: AbortSignal,
): Promise<RemoteProbeDiagnostics> {
  const trimmed = url.trim();
  const checkedAt = new Date().toISOString();

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(trimmed);
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      throw new Error('Protocolo no admitido');
    }
  } catch {
    return {
      url: trimmed,
      checkedAt,
      corsStatus: 'unknown',
      rangeStatus: 'unknown',
      httpStatus: null,
      contentLengthBytes: null,
      canConnectDirectly: false,
      summary: 'URL inválida',
      detail: 'Ingrese una dirección HTTP/HTTPS válida que apunte a un archivo GeoTIFF.',
    };
  }

  try {
    const response = await fetch(trimmed, {
      method: 'GET',
      mode: 'cors',
      headers: {
        Range: 'bytes=0-1023',
      },
      signal,
    });

    const contentRangeTotal = parseContentRangeTotal(response.headers.get('Content-Range'));
    const contentLengthHeader = response.headers.get('Content-Length');
    const contentLengthBytes =
      contentRangeTotal ??
      (contentLengthHeader && Number.isFinite(Number(contentLengthHeader))
        ? Number(contentLengthHeader)
        : null);

    // Cancelar cuerpo inmediatamente para no transferir bytes innecesarios
    try {
      await response.body?.cancel();
    } catch {
      // Ignorar si ya fue cerrado
    }

    if (response.status === 206) {
      return {
        url: trimmed,
        checkedAt,
        corsStatus: 'supported',
        rangeStatus: 'supported',
        httpStatus: 206,
        contentLengthBytes,
        canConnectDirectly: true,
        summary: 'CORS y HTTP Range compatibles (206 Partial Content)',
        detail:
          'El servidor permite acceso directo desde el navegador mediante lectura parcial optimizada por rangos de bytes.',
      };
    }

    if (response.status === 200) {
      return {
        url: trimmed,
        checkedAt,
        corsStatus: 'supported',
        rangeStatus: 'unsupported',
        httpStatus: 200,
        contentLengthBytes,
        canConnectDirectly: false,
        summary: 'CORS compatible, pero sin soporte HTTP Range (200 OK)',
        detail:
          'El servidor respondió con el archivo completo en lugar de 206 Partial Content. Para evitar descargar ~190 MB en memoria, cargue el archivo localmente o utilice un servidor COG con HTTP Range.',
      };
    }

    return {
      url: trimmed,
      checkedAt,
      corsStatus: 'supported',
      rangeStatus: 'unknown',
      httpStatus: response.status,
      contentLengthBytes,
      canConnectDirectly: false,
      summary: `Error HTTP ${response.status}`,
      detail: `El servidor respondió con el código HTTP ${response.status} al verificar el archivo GeoTIFF.`,
    };
  } catch (error: unknown) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }

    const isUcDavis = parsedUrl.hostname.toLowerCase().includes('geodata.ucdavis.edu');
    return {
      url: trimmed,
      checkedAt,
      corsStatus: 'blocked',
      rangeStatus: isUcDavis ? 'supported' : 'unknown',
      httpStatus: null,
      contentLengthBytes: null,
      canConnectDirectly: false,
      summary: 'Acceso remoto bloqueado por CORS en el navegador',
      detail: isUcDavis
        ? 'El servidor geodata.ucdavis.edu admite solicitudes HTTP Range (206 Partial Content), pero no expone la cabecera Access-Control-Allow-Origin. Por seguridad del navegador (política CORS), descargue MEX_wc2.1_30s_bio.tif y cárguelo en modo Archivo local, o indique una URL espejo (COG/GeoTIFF) con CORS habilitado.'
        : 'El navegador bloqueó la solicitud por ausencia de cabeceras CORS (Access-Control-Allow-Origin) o por un fallo de conectividad hacia el host remoto.',
    };
  }
}

export class WorldClimRasterSession {
  private readonly tiff: GeoTIFF;
  private readonly image: GeoTIFFImage;
  public readonly diagnostics: RasterSourceDiagnostics;

  private constructor(
    tiff: GeoTIFF,
    image: GeoTIFFImage,
    diagnostics: RasterSourceDiagnostics,
  ) {
    this.tiff = tiff;
    this.image = image;
    this.diagnostics = diagnostics;
  }

  public static async fromLocalFile(file: File): Promise<WorldClimRasterSession> {
    const tiff = await fromBlob(file);
    return WorldClimRasterSession.initializeSession(tiff, {
      sourceType: 'local',
      sourceName: file.name,
      fileSizeBytes: file.size,
      corsStatus: 'not-applicable',
      rangeStatus: 'not-applicable',
    });
  }

  public static async fromRemoteUrl(
    url: string,
    probe: RemoteProbeDiagnostics,
  ): Promise<WorldClimRasterSession> {
    const tiff = await fromUrl(url, {
      allowFullFile: false,
    });
    return WorldClimRasterSession.initializeSession(tiff, {
      sourceType: 'remote',
      sourceName: url,
      fileSizeBytes: probe.contentLengthBytes,
      corsStatus: probe.corsStatus,
      rangeStatus: probe.rangeStatus,
    });
  }

  private static async initializeSession(
    tiff: GeoTIFF,
    meta: {
      sourceType: 'local' | 'remote';
      sourceName: string;
      fileSizeBytes: number | null;
      corsStatus: RemoteProtocolStatus;
      rangeStatus: RemoteProtocolStatus;
    },
  ): Promise<WorldClimRasterSession> {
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
      throw new Error(
        'El archivo no contiene etiquetas georreferenciadas válidas (ModelPixelScale/ModelTiepoint o GeoTransform).',
      );
    }
    const bbox: [number, number, number, number] = [
      bboxRaw[0],
      bboxRaw[1],
      bboxRaw[2],
      bboxRaw[3],
    ];

    const resolution = image.getResolution();
    const resolutionXDeg = Math.abs(resolution[0]);
    const resolutionYDeg = Math.abs(resolution[1]);
    const resolutionArcSec = Number((resolutionXDeg * 3600).toFixed(2));
    const midLatRad = (((bbox[1] + bbox[3]) / 2) * Math.PI) / 180;
    const approxResolutionKm = Number(
      (((resolutionYDeg * KM_PER_DEG_LAT) + (resolutionXDeg * KM_PER_DEG_LAT * Math.cos(midLatRad))) / 2).toFixed(2),
    );

    const geoKeys = image.getGeoKeys() as Record<string, unknown> | null | undefined;
    const crs = extractCrsInfo(geoKeys);
    const { noDataTagValue, noDataDescriptor } = parseRawNoDataTag(image);
    const scaleInfo = detectScaleInfo(sampleFormat, bitsPerSample);

    const tileWidth = image.getTileWidth();
    const tileHeight = image.getTileHeight();
    const storageLayout = image.isTiled
      ? `Teselas (${tileWidth} × ${tileHeight} px)`
      : `Franjas (${tileWidth} × ${tileHeight} px)`;

    const warnings: RasterValidationWarning[] = [];

    if (!crs.isWgs84) {
      warnings.push({
        code: 'crs-mismatch',
        severity: 'warning',
        message: `El archivo declara ${crs.crsCode} (${crs.crsName}) en lugar de WGS 84 (EPSG:4326). La correspondencia geográfica requiere coordenadas WGS 84.`,
      });
    }

    if (bandCount !== 19) {
      warnings.push({
        code: 'band-count',
        severity: 'warning',
        message: `Se detectaron ${bandCount} bandas en lugar de las 19 esperadas (BIO1–BIO19). Solo se extraerán las bandas presentes.`,
      });
    }

    if (Math.abs(resolutionArcSec - 30) > 1.5) {
      warnings.push({
        code: 'resolution-diff',
        severity: 'info',
        message: `La resolución espacial detectada es de ${resolutionArcSec}″ (~${approxResolutionKm} km), diferente a la resolución nominal de 30″ (~1 km).`,
      });
    }

    if (!scaleInfo.isDirectPhysical) {
      warnings.push({
        code: 'integer-format',
        severity: 'warning',
        message:
          'El archivo utiliza datos enteros en lugar de Float32. Revise si corresponde a WorldClim 1.4 (escala ×10 en temperaturas) antes de interpretar los valores.',
      });
    }

    const diagnostics: RasterSourceDiagnostics = {
      sourceType: meta.sourceType,
      sourceName: meta.sourceName,
      fileSizeBytes: meta.fileSizeBytes,
      datasetName: WORLDCLIM_DATASET_LABEL,
      period: WORLDCLIM_PERIOD,
      crsCode: crs.crsCode,
      crsName: crs.crsName,
      isWgs84: crs.isWgs84,
      width,
      height,
      bandCount,
      bandOrderNote:
        bandCount === 19
          ? 'Secuencial: Banda 1 (BIO1) → Banda 19 (BIO19)'
          : `Secuencial parcial: 1 a ${Math.min(bandCount, 19)}`,
      resolutionXDeg,
      resolutionYDeg,
      resolutionArcSec,
      approxResolutionKm,
      bbox,
      sampleFormatLabel: describeSampleFormat(sampleFormat, bitsPerSample),
      noDataDescriptor,
      noDataTagValue,
      scaleInfo,
      storageLayout,
      corsStatus: meta.corsStatus,
      rangeStatus: meta.rangeStatus,
      warnings,
      loadedAt: new Date().toISOString(),
    };

    return new WorldClimRasterSession(tiff, image, diagnostics);
  }

  /**
   * Extrae directamente el píxel correspondiente a (lat, lng) sin interpolación.
   */
  public async extractPoint(coords: Coordinates): Promise<BioclimPointResult> {
    const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const { bbox, width, height, resolutionXDeg, resolutionYDeg, bandCount, noDataTagValue } =
      this.diagnostics;
    const [minX, minY, maxX, maxY] = bbox;

    // Verificación estricta de cobertura geográfica
    if (
      coords.lng < minX ||
      coords.lng > maxX ||
      coords.lat < minY ||
      coords.lat > maxY
    ) {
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

    // Cálculo exacto de columna y fila del píxel (RasterPixelIsArea)
    const rawCol = Math.floor((coords.lng - minX) / resolutionXDeg);
    const rawRow = Math.floor((maxY - coords.lat) / resolutionYDeg);
    const col = Math.min(width - 1, Math.max(0, rawCol));
    const row = Math.min(height - 1, Math.max(0, rawRow));

    const westLng = minX + col * resolutionXDeg;
    const eastLng = westLng + resolutionXDeg;
    const northLat = maxY - row * resolutionYDeg;
    const southLat = northLat - resolutionYDeg;

    const centerLat = Number(((northLat + southLat) / 2).toFixed(6));
    const centerLng = Number(((westLng + eastLng) / 2).toFixed(6));
    const approxHeightKm = Number((resolutionYDeg * KM_PER_DEG_LAT).toFixed(3));
    const approxWidthKm = Number(
      (resolutionXDeg * KM_PER_DEG_LAT * Math.cos((centerLat * Math.PI) / 180)).toFixed(3),
    );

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
      approxWidthKm,
      approxHeightKm,
    };

    // Lectura puntual exacta de ventana 1x1 píxel (sin interpolación ni remuestreo)
    const rasters = await this.image.readRasters({
      window: [col, row, col + 1, row + 1],
      interleave: false,
    });

    const availableBands = Math.min(bandCount, BIOCLIM_VARIABLES.length);
    const readings: BioclimBandReading[] = [];
    let validCount = 0;
    let zeroCount = 0;
    let noDataCount = 0;

    for (let i = 0; i < BIOCLIM_VARIABLES.length; i++) {
      const spec = BIOCLIM_VARIABLES[i];

      if (i >= availableBands) {
        noDataCount += 1;
        readings.push({
          spec,
          rawValue: null,
          value: null,
          status: 'nodata',
        });
        continue;
      }

      const bandArray = rasters[i] as ArrayLike<number> | undefined;
      const raw = bandArray && bandArray.length > 0 ? Number(bandArray[0]) : Number.NaN;
      const status = classifyRasterValue(raw, noDataTagValue);

      if (status === 'nodata') {
        noDataCount += 1;
        readings.push({
          spec,
          rawValue: Number.isFinite(raw) ? raw : null,
          value: null,
          status: 'nodata',
        });
      } else if (status === 'zero') {
        zeroCount += 1;
        readings.push({
          spec,
          rawValue: 0,
          value: 0,
          status: 'zero',
        });
      } else {
        validCount += 1;
        readings.push({
          spec,
          rawValue: raw,
          value: raw,
          status: 'valid',
        });
      }
    }

    const readDurationMs = Math.max(
      1,
      Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startMs),
    );

    const allNoData = validCount === 0 && zeroCount === 0;

    return {
      status: allNoData ? 'all-nodata' : 'ok',
      queryCoords: coords,
      pixel,
      readings,
      validCount,
      zeroCount,
      noDataCount,
      readDurationMs,
    };
  }

  public getImage(): GeoTIFFImage {
    return this.image;
  }

  public close(): void {
    // Liberar referencia interna al objeto GeoTIFF
    void this.tiff;
  }
}

export function formatFileSize(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes)) return 'No reportado';
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${bytes} B`;
}
