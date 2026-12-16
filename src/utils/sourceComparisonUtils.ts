import { CHELSA_CATALOG } from '../config/chelsa';
import { BIOCLIM_VARIABLES } from '../config/worldclim';
import type { BioclimPointResult, RasterValueStatus } from '../types/bioclima';
import type { SourceComparisonRow } from '../types/chelsa';
import type { Coordinates } from '../types/geo';
import { downloadCsvFile } from './../utils/exportUtils';
import { formatDecimalCoord } from './geodesy';

export const WORLDCLIM_CHELSA_METHOD_WARNING =
  'Advertencia metodológica: las diferencias entre WorldClim 2.1 (1970–2000) y CHELSA 2.1 (1981–2010) reflejan diferencias en sus fuentes meteorológicas, algoritmos de interpolación y downscaling orográfico, periodos de referencia, resoluciones efectivas y definiciones de variables (especialmente BIO3, BIO8–BIO11 y BIO15). Estas diferencias NO deben interpretarse automáticamente como evidencia de cambio climático.';

/**
 * Construye la tabla científica comparativa entre WorldClim 2.1 y CHELSA 2.1
 * para una misma coordenada geográfica, respetando estrictamente la escala de medida
 * (nunca calcula diferencias porcentuales en temperaturas expresadas en °C).
 */
export function buildWorldClimChelsaComparisonRows(
  worldclimResult: BioclimPointResult,
  chelsaResult: BioclimPointResult,
): SourceComparisonRow[] {
  const wcByCode = new Map(worldclimResult.readings.map((r) => [r.spec.code, r]));
  const chByCode = new Map(chelsaResult.readings.map((r) => [r.spec.code, r]));

  return CHELSA_CATALOG.map((chelsaMeta, idx) => {
    const wcSpec = BIOCLIM_VARIABLES[idx];
    const wcReading = wcByCode.get(chelsaMeta.code);
    const chReading = chByCode.get(chelsaMeta.code);

    const wcStatus: RasterValueStatus | 'missing' = wcReading ? wcReading.status : 'missing';
    const chStatus: RasterValueStatus | 'missing' = chReading ? chReading.status : 'missing';

    const wcVal =
      wcReading && (wcReading.status === 'valid' || wcReading.status === 'zero')
        ? wcReading.value
        : null;
    const chVal =
      chReading && (chReading.status === 'valid' || chReading.status === 'zero')
        ? chReading.value
        : null;

    const absoluteDiff =
      wcVal !== null && chVal !== null ? Number((chVal - wcVal).toFixed(4)) : null;

    let percentDiff: number | null = null;
    let percentDiffNote = '';

    if (!chelsaMeta.allowPercentageDiff) {
      if (chelsaMeta.displayUnit === '°C') {
        percentDiffNote = 'N/A (°C: escala de intervalo)';
      } else {
        percentDiffNote = 'N/A (índice / escala no proporcional)';
      }
    } else if (wcVal === null || chVal === null) {
      percentDiffNote = 'Sin par válido';
    } else if (Math.abs(wcVal) < 1e-9) {
      percentDiffNote = 'Indefinido (WorldClim = 0 mm)';
    } else {
      percentDiff = Number((((chVal - wcVal) / wcVal) * 100).toFixed(2));
      percentDiffNote = '((CHELSA − WorldClim) / WorldClim) × 100';
    }

    return {
      code: chelsaMeta.code,
      name: wcSpec.name,
      shortLabel: wcSpec.shortLabel,
      group: chelsaMeta.group,
      unit: chelsaMeta.displayUnit,
      decimals: Math.max(wcSpec.decimals, chelsaMeta.decimals),
      worldclimValue: wcVal,
      worldclimStatus: wcStatus,
      chelsaValue: chVal,
      chelsaStatus: chStatus,
      absoluteDiff,
      percentDiff,
      percentDiffAllowed: chelsaMeta.allowPercentageDiff,
      percentDiffNote,
      homologated: chelsaMeta.homologatedWithWorldClim,
      transformationNote: chelsaMeta.transformationNote,
      comparabilityNote: chelsaMeta.comparabilityNote,
    };
  });
}

/**
 * Descarga en formato CSV (UTF-8 con BOM) la tabla comparativa WorldClim 2.1 vs CHELSA 2.1.
 */
export function exportWorldClimChelsaComparisonCsv(
  rows: SourceComparisonRow[],
  coords: Coordinates,
  localityName?: string,
): void {
  const headers = [
    'Código BIO',
    'Variable',
    'Grupo',
    'Valor WorldClim 2.1 (1970-2000)',
    'Valor CHELSA 2.1 (1981-2010)',
    'Unidad homologada',
    'Diferencia absoluta (CHELSA - WorldClim)',
    'Diferencia porcentual (%)',
    'Transformación CHELSA',
    'Observaciones de comparabilidad',
  ];

  const csvRows = rows.map((row) => [
    row.code,
    row.name,
    row.group === 'thermal' ? 'Térmica' : 'Pluviométrica',
    row.worldclimValue !== null
      ? row.worldclimValue.toFixed(row.decimals)
      : row.worldclimStatus === 'nodata'
        ? 'NoData'
        : 'Sin datos',
    row.chelsaValue !== null
      ? row.chelsaValue.toFixed(row.decimals)
      : row.chelsaStatus === 'nodata'
        ? 'NoData'
        : 'Sin datos',
    row.unit,
    row.absoluteDiff !== null ? row.absoluteDiff.toFixed(row.decimals) : '—',
    row.percentDiff !== null ? `${row.percentDiff.toFixed(2)}%` : row.percentDiffNote,
    row.transformationNote,
    row.comparabilityNote,
  ]);

  const safeLat = coords.lat.toFixed(4).replace('-', 'S');
  const safeLng = coords.lng.toFixed(4).replace('-', 'O');

  downloadCsvFile(
    `BIOCLIMA_WorldClim_vs_CHELSA_${safeLat}_${safeLng}.csv`,
    headers,
    csvRows,
    [
      'BIOCLIMA - Comparación WorldClim 2.1 (1970-2000) vs CHELSA 2.1 (1981-2010)',
      `Coordenadas WGS 84: ${formatDecimalCoord(coords.lat, 6)}, ${formatDecimalCoord(coords.lng, 6)}${localityName ? ` (${localityName})` : ''}`,
      WORLDCLIM_CHELSA_METHOD_WARNING,
    ],
  );
}

/**
 * Descarga en CSV (UTF-8 con BOM) las 19 variables de una consulta puntual (WorldClim, CHELSA o personalizado).
 */
export function exportSinglePointBioclimCsv(params: {
  pointResult: BioclimPointResult;
  datasetName: string;
  period: string;
  coords: Coordinates;
  localityName?: string;
}): void {
  const { pointResult, datasetName, period, coords, localityName } = params;
  const headers = ['Código BIO', 'Variable', 'Grupo', 'Valor', 'Unidad', 'Estado', 'Descripción'];

  const rows = pointResult.readings.map((r) => [
    r.spec.code,
    r.spec.name,
    r.spec.group === 'thermal' ? 'Térmica' : 'Pluviométrica',
    r.value !== null ? r.value.toFixed(r.spec.decimals) : 'NoData',
    r.spec.unit,
    r.status === 'nodata' ? 'NoData' : r.status === 'zero' ? 'Cero real (0)' : 'Válido',
    r.spec.description,
  ]);

  const safeLat = coords.lat.toFixed(4).replace('-', 'S');
  const safeLng = coords.lng.toFixed(4).replace('-', 'O');
  const slug = datasetName.toLowerCase().replace(/[^a-z0-9]+/g, '_');

  downloadCsvFile(`BIOCLIMA_${slug}_${safeLat}_${safeLng}.csv`, headers, rows, [
    `BIOCLIMA - Caracterización bioclimática puntual (${datasetName} · ${period})`,
    `Coordenadas WGS 84: ${formatDecimalCoord(coords.lat, 6)}, ${formatDecimalCoord(coords.lng, 6)}${localityName ? ` (${localityName})` : ''}`,
    pointResult.pixel
      ? `Centro de píxel: ${formatDecimalCoord(pointResult.pixel.center.lat, 6)}, ${formatDecimalCoord(pointResult.pixel.center.lng, 6)} (Col ${pointResult.pixel.col}, Fila ${pointResult.pixel.row})`
      : 'Sin geometría de píxel',
  ]);
}
