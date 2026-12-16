import { Download, Eye, EyeOff, Loader2, LocateFixed, RefreshCw } from 'lucide-react';
import { CHELSA_CATALOG_BY_CODE } from '../../config/chelsa';
import {
  HIGHLIGHTED_BIO_CODES,
  PLUVIOMETRIC_VARIABLES,
  THERMAL_VARIABLES,
} from '../../config/worldclim';
import type {
  BioclimBandReading,
  BioclimPointResult,
  RasterSourceDiagnostics,
} from '../../types/bioclima';
import type { ChelsaPointQueryState } from '../../types/chelsa';
import type { SelectedLocation } from '../../types/geo';
import { formatDecimalCoord } from '../../utils/geodesy';
import { exportSinglePointBioclimCsv } from '../../utils/sourceComparisonUtils';

interface BioclimPointResultsProps {
  diagnostics: RasterSourceDiagnostics | null;
  pointResult: BioclimPointResult;
  selectedLocation?: SelectedLocation | null;
  chelsaQueryState?: ChelsaPointQueryState | null;
  onRetryChelsaVariable?: (bioNumber: number) => void;
  showPixelExtent: boolean;
  onTogglePixelExtent: () => void;
  onZoomToPixel: (bounds: [[number, number], [number, number]]) => void;
}

function formatBandValue(reading: BioclimBandReading): string {
  if (reading.status === 'nodata' || reading.value === null) {
    return 'NoData';
  }
  if (reading.status === 'zero') {
    return reading.spec.decimals > 0
      ? (0).toLocaleString('es-MX', {
          minimumFractionDigits: reading.spec.decimals,
          maximumFractionDigits: reading.spec.decimals,
        })
      : '0';
  }
  return reading.value.toLocaleString('es-MX', {
    minimumFractionDigits: reading.spec.decimals,
    maximumFractionDigits: reading.spec.decimals,
  });
}

function BioclimVariableTable({
  title,
  readings,
  isChelsaSource,
  chelsaQueryState,
  onRetryChelsaVariable,
}: {
  title: string;
  readings: BioclimBandReading[];
  isChelsaSource: boolean;
  chelsaQueryState?: ChelsaPointQueryState | null;
  onRetryChelsaVariable?: (bioNumber: number) => void;
}) {
  return (
    <div className="space-y-2">
      <h4 className="text-[11.5px] font-semibold text-slate-700 dark:text-slate-300">{title}</h4>
      <div className="border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50 dark:bg-[#0B1117] border-b border-slate-200 dark:border-slate-800 text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
              <th className="py-1.5 pl-2.5 pr-1.5">Código</th>
              <th className="py-1.5 px-1.5">Variable y descripción</th>
              <th className="py-1.5 pl-1.5 pr-2.5 text-right">Valor</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
            {readings.map((reading) => {
              const formatted = formatBandValue(reading);
              const isNoData = reading.status === 'nodata';
              const isZero = reading.status === 'zero';
              const chelsaMeta = isChelsaSource
                ? CHELSA_CATALOG_BY_CODE.get(reading.spec.code)
                : undefined;
              const chelsaBand = chelsaQueryState?.bands[reading.spec.index];
              const isBandError = chelsaBand?.status === 'error';
              const isBandLoading = chelsaBand?.status === 'loading';

              return (
                <tr
                  key={reading.spec.code}
                  className="align-top hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                >
                  <td className="py-2 pl-2.5 pr-1.5 font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                    {reading.spec.code}
                  </td>
                  <td className="py-2 px-1.5">
                    <div className="text-[11.5px] font-medium text-slate-900 dark:text-slate-100 leading-snug">
                      {reading.spec.name}
                    </div>
                    <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                      {reading.spec.description}
                    </p>
                    {chelsaMeta && (
                      <p className="text-[10px] text-teal-800/90 dark:text-teal-400/90 leading-snug mt-0.5">
                        {chelsaMeta.homologatedWithWorldClim
                          ? `Homologado con WorldClim · ${chelsaMeta.transformationNote}`
                          : chelsaMeta.transformationNote}
                      </p>
                    )}
                  </td>
                  <td className="py-2 pl-1.5 pr-2.5 text-right whitespace-nowrap">
                    {isBandLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-600 dark:text-teal-400 inline" />
                    ) : isBandError && onRetryChelsaVariable ? (
                      <button
                        type="button"
                        onClick={() => onRetryChelsaVariable(reading.spec.index + 1)}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded cursor-pointer"
                      >
                        <RefreshCw className="w-2.5 h-2.5" />
                        <span>Reintentar</span>
                      </button>
                    ) : isNoData ? (
                      <span className="font-mono text-[11px] italic text-amber-700 dark:text-amber-400">
                        NoData
                      </span>
                    ) : (
                      <div>
                        <span className="font-mono text-[12px] font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                          {formatted}
                        </span>
                        <span className="ml-1 font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                          {reading.spec.unit}
                        </span>
                        {isZero && (
                          <div className="text-[10px] text-teal-700 dark:text-teal-400 mt-0.5">
                            Valor cero real
                          </div>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function BioclimPointResults({
  diagnostics,
  pointResult,
  selectedLocation,
  chelsaQueryState,
  onRetryChelsaVariable,
  showPixelExtent,
  onTogglePixelExtent,
  onZoomToPixel,
}: BioclimPointResultsProps) {
  const readingByCode = new Map(pointResult.readings.map((r) => [r.spec.code, r]));
  const highlightedReadings = HIGHLIGHTED_BIO_CODES.map((code) => readingByCode.get(code)).filter(
    (item): item is BioclimBandReading => Boolean(item),
  );
  const thermalReadings = THERMAL_VARIABLES.map((v) => readingByCode.get(v.code)).filter(
    (item): item is BioclimBandReading => Boolean(item),
  );
  const pluviometricReadings = PLUVIOMETRIC_VARIABLES.map((v) => readingByCode.get(v.code)).filter(
    (item): item is BioclimBandReading => Boolean(item),
  );

  const datasetLabel = diagnostics?.datasetName ?? 'WorldClim 2.1';
  const periodLabel = diagnostics?.period ?? '1970–2000';
  const isChelsaSource = Boolean(
    chelsaQueryState || diagnostics?.datasetName.toUpperCase().includes('CHELSA'),
  );
  const failedChelsaBands = chelsaQueryState
    ? chelsaQueryState.bands.filter((b) => b.status === 'error')
    : [];

  const handleExportCsv = () => {
    if (!pointResult.queryCoords || pointResult.readings.length === 0) return;
    exportSinglePointBioclimCsv({
      pointResult,
      datasetName: datasetLabel,
      period: periodLabel,
      coords: pointResult.queryCoords,
      localityName: selectedLocation?.locality?.primaryName,
    });
  };

  return (
    <section className="p-4 space-y-4" aria-labelledby="results-bioclim-heading">
      <div className="flex items-baseline justify-between gap-2">
        <h3
          id="results-bioclim-heading"
          className="text-xs font-semibold text-slate-800 dark:text-slate-200"
        >
          Caracterización bioclimática por punto
        </h3>
        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 text-right">
          {datasetLabel} · {periodLabel}
        </span>
      </div>

      {/* Estado 1: Sin fuente GeoTIFF cargada */}
      {pointResult.status === 'no-source' && (
        <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          <p className="font-medium text-slate-800 dark:text-slate-200">
            Fuente ráster no cargada
          </p>
          <p>
            Seleccione una fuente climática en el panel izquierdo (por ejemplo{' '}
            <span className="font-mono text-slate-800 dark:text-slate-200">CHELSA 2.1</span> en
            línea o cargue el archivo GeoTIFF{' '}
            <span className="font-mono text-slate-800 dark:text-slate-200">
              MEX_wc2.1_30s_bio.tif
            </span>
            ) para extraer las 19 variables bioclimáticas (BIO1–BIO19) del punto seleccionado.
          </p>
        </div>
      )}

      {/* Estado 2: Fuente cargada, esperando selección de punto */}
      {pointResult.status === 'idle' && (
        <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          <p className="font-medium text-slate-800 dark:text-slate-200">
            Ráster preparado para consulta puntual
          </p>
          <p>
            Seleccione un punto sobre el mapa, ingrese coordenadas o busque una localidad dentro de
            la cobertura de {datasetLabel} para recuperar los valores originales del píxel sin
            interpolación.
          </p>
        </div>
      )}

      {/* Estado 3: Leyendo píxel (con progreso 1..19 para CHELSA COG) */}
      {pointResult.status === 'loading' && (
        <div className="space-y-2 py-1">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-teal-700 dark:text-teal-400 shrink-0" />
              <span>
                {chelsaQueryState
                  ? 'Consultando archivos COG de CHELSA 2.1...'
                  : 'Leyendo las 19 bandas del píxel en el archivo GeoTIFF...'}
              </span>
            </span>
            {chelsaQueryState && (
              <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                {chelsaQueryState.completedCount}/19
              </span>
            )}
          </div>
          {chelsaQueryState && (
            <div className="h-1.5 w-full bg-slate-200 dark:bg-slate-800 rounded overflow-hidden">
              <div
                className="h-full bg-teal-600 dark:bg-teal-500 transition-all duration-150"
                style={{
                  width: `${Math.round((chelsaQueryState.completedCount / 19) * 100)}%`,
                }}
              />
            </div>
          )}
        </div>
      )}

      {/* Estado 4: Punto fuera de cobertura */}
      {pointResult.status === 'out-of-bounds' && diagnostics && (
        <div
          role="status"
          className="p-3 rounded-md bg-slate-50 dark:bg-[#0B1117] border border-slate-200 dark:border-slate-800 space-y-2 text-xs"
        >
          <p className="font-semibold text-slate-900 dark:text-slate-100">
            Punto fuera de cobertura del ráster
          </p>
          <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
            Las coordenadas consultadas se ubican fuera de la extensión geográfica del archivo
            cargado. No se realiza extrapolación ni asignación de valores.
          </p>
          <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            Cobertura: Lon [{diagnostics.bbox[0].toFixed(2)}°, {diagnostics.bbox[2].toFixed(2)}°] ·
            Lat [{diagnostics.bbox[1].toFixed(2)}°, {diagnostics.bbox[3].toFixed(2)}°]
          </p>
        </div>
      )}

      {/* Estado 5: Todas las bandas son NoData */}
      {pointResult.status === 'all-nodata' && pointResult.pixel && (
        <div
          role="status"
          className="p-3 rounded-md bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 space-y-2.5 text-xs"
        >
          <p className="font-semibold text-amber-950 dark:text-amber-200">
            Píxel sin datos climáticos (NoData en las 19 bandas)
          </p>
          <p className="text-amber-900/90 dark:text-amber-300/90 leading-relaxed">
            El punto se encuentra dentro de la extensión de {datasetLabel}, pero la celda
            corresponde a una zona enmascarada o cuerpo de agua sin registro. Este estado es
            distinto de un valor numérico cero (0).
          </p>
          <div className="text-[11px] font-mono tabular-nums text-amber-900 dark:text-amber-200 space-y-0.5">
            <div>
              Píxel: col {pointResult.pixel.col}, fila {pointResult.pixel.row}
            </div>
            <div>
              Centro del píxel: {formatDecimalCoord(pointResult.pixel.center.lat, 6)}°,{' '}
              {formatDecimalCoord(pointResult.pixel.center.lng, 6)}°
            </div>
          </div>
          <div className="flex items-center gap-2 pt-0.5">
            <button
              type="button"
              onClick={onTogglePixelExtent}
              className="h-8 px-2.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-950 dark:text-amber-100 bg-white/80 dark:bg-[#111822] border border-amber-300 dark:border-amber-700 rounded cursor-pointer whitespace-nowrap"
            >
              {showPixelExtent ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>{showPixelExtent ? 'Ocultar píxel' : 'Mostrar píxel'}</span>
            </button>
            <button
              type="button"
              onClick={() => onZoomToPixel(pointResult.pixel!.bounds)}
              className="h-8 px-2.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-950 dark:text-amber-100 bg-white/80 dark:bg-[#111822] border border-amber-300 dark:border-amber-700 rounded cursor-pointer whitespace-nowrap"
            >
              <LocateFixed className="w-3.5 h-3.5" />
              <span>Acercar al píxel</span>
            </button>
          </div>
        </div>
      )}

      {/* Estado 6: Error de conexión o lectura */}
      {pointResult.status === 'error' && (
        <div
          role="alert"
          className="p-3 rounded-md bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/70 space-y-1.5 text-xs"
        >
          <p className="font-semibold text-rose-900 dark:text-rose-200">
            Error al extraer datos del píxel
          </p>
          <p className="text-rose-800 dark:text-rose-300 leading-relaxed">
            {pointResult.errorMessage ||
              'No fue posible leer las bandas ráster para las coordenadas seleccionadas.'}
          </p>
        </div>
      )}

      {/* Estado 7: Extracción válida */}
      {pointResult.status === 'ok' && pointResult.pixel && (
        <div className="space-y-4">
          {/* Información del píxel consultado y controles de extensión */}
          <div className="p-3 rounded-md bg-slate-50 dark:bg-[#0B1117] border border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                Píxel consultado (sin interpolación)
              </span>
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Col {pointResult.pixel.col} · Fila {pointResult.pixel.row}
              </span>
            </div>

            <dl className="space-y-1 text-[11.5px]">
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Centro del píxel</dt>
                <dd
                  data-testid="bioclim-pixel-center"
                  className="font-mono tabular-nums text-slate-900 dark:text-slate-100 text-right"
                >
                  {formatDecimalCoord(pointResult.pixel.center.lat, 6)}°,{' '}
                  {formatDecimalCoord(pointResult.pixel.center.lng, 6)}°
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Extensión aproximada</dt>
                <dd className="font-mono tabular-nums text-slate-700 dark:text-slate-300 text-right">
                  {pointResult.pixel.approxWidthKm.toFixed(2)} ×{' '}
                  {pointResult.pixel.approxHeightKm.toFixed(2)} km
                </dd>
              </div>
            </dl>

            <div className="pt-0.5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onTogglePixelExtent}
                className="h-8 px-2.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-800 dark:text-slate-100 bg-white dark:bg-[#111822] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded transition-colors cursor-pointer whitespace-nowrap"
              >
                {showPixelExtent ? (
                  <EyeOff className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                ) : (
                  <Eye className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                )}
                <span>{showPixelExtent ? 'Ocultar extensión' : 'Mostrar extensión'}</span>
              </button>

              <button
                type="button"
                onClick={() => onZoomToPixel(pointResult.pixel!.bounds)}
                className="h-8 px-2.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 dark:hover:bg-teal-900/50 border border-teal-200 dark:border-teal-800 rounded transition-colors cursor-pointer whitespace-nowrap"
              >
                <LocateFixed className="w-3.5 h-3.5" />
                <span>Acercar al píxel</span>
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                className="h-8 px-2.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-800 dark:text-slate-100 bg-white dark:bg-[#111822] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                <span>CSV</span>
              </button>
            </div>
          </div>

          {failedChelsaBands.length > 0 && onRetryChelsaVariable && (
            <div className="p-2.5 rounded-md bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/70 space-y-1.5 text-[11px]">
              <p className="font-semibold text-rose-900 dark:text-rose-200">
                {failedChelsaBands.length} variable(s) sin recuperar en CHELSA 2.1:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {failedChelsaBands.map((band) => (
                  <button
                    key={band.meta.code}
                    type="button"
                    onClick={() => onRetryChelsaVariable(band.meta.bioNumber)}
                    className="h-6 px-2 inline-flex items-center gap-1 font-mono text-[10.5px] font-medium bg-white dark:bg-[#111822] text-rose-800 dark:text-rose-200 border border-rose-300 dark:border-rose-700 rounded cursor-pointer hover:bg-rose-50 dark:hover:bg-rose-950/60"
                  >
                    <RefreshCw className="w-2.5 h-2.5" />
                    <span>Reintentar {band.meta.code}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Resumen de estado de las 19 bandas (texto limpio sin píldoras) */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            <span>{pointResult.validCount + pointResult.zeroCount} con registro</span>
            {pointResult.zeroCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-teal-700 dark:text-teal-400">
                  {pointResult.zeroCount} valor cero real (0)
                </span>
              </>
            )}
            {pointResult.noDataCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-700 dark:text-amber-400">
                  {pointResult.noDataCount} NoData
                </span>
              </>
            )}
            {pointResult.readDurationMs !== null && (
              <>
                <span aria-hidden="true">·</span>
                <span>{pointResult.readDurationMs} ms</span>
              </>
            )}
          </div>

          {/* 6 Tarjetas destacadas: BIO1, BIO5, BIO6, BIO7, BIO12, BIO14 */}
          <div className="space-y-2">
            <h4 className="text-[11.5px] font-semibold text-slate-700 dark:text-slate-300">
              Indicadores bioclimáticos clave
            </h4>
            <div className="grid grid-cols-2 gap-2">
              {highlightedReadings.map((reading) => {
                const isNoData = reading.status === 'nodata';
                const isZero = reading.status === 'zero';
                const formatted = formatBandValue(reading);
                return (
                  <div
                    key={reading.spec.code}
                    data-testid={`bio-card-${reading.spec.code}`}
                    className="p-2.5 rounded-md bg-slate-50/80 dark:bg-[#0B1117] border border-slate-200 dark:border-slate-800 flex flex-col justify-between"
                  >
                    <div className="flex items-baseline justify-between gap-1">
                      <span className="text-[11px] font-mono font-semibold text-teal-800 dark:text-teal-400">
                        {reading.spec.code}
                      </span>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400">
                        {reading.spec.group === 'thermal' ? 'Térmica' : 'Pluvial'}
                      </span>
                    </div>

                    <div className="mt-1.5 flex items-baseline">
                      {isNoData ? (
                        <span className="text-sm font-mono italic text-amber-700 dark:text-amber-400">
                          NoData
                        </span>
                      ) : (
                        <>
                          <span className="text-lg font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                            {formatted}
                          </span>
                          <span className="ml-1 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            {reading.spec.unit}
                          </span>
                        </>
                      )}
                    </div>

                    <p className="mt-1 text-[10.5px] text-slate-600 dark:text-slate-400 leading-tight">
                      {reading.spec.shortLabel}
                      {isZero ? ' · cero real' : ''}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Tabla separada: Variables térmicas (BIO1–BIO11) */}
          <BioclimVariableTable
            title="Variables térmicas (BIO1–BIO11)"
            readings={thermalReadings}
            isChelsaSource={isChelsaSource}
            chelsaQueryState={chelsaQueryState}
            onRetryChelsaVariable={onRetryChelsaVariable}
          />

          {/* Tabla separada: Variables pluviométricas (BIO12–BIO19) */}
          <BioclimVariableTable
            title="Variables pluviométricas (BIO12–BIO19)"
            readings={pluviometricReadings}
            isChelsaSource={isChelsaSource}
            chelsaQueryState={chelsaQueryState}
            onRetryChelsaVariable={onRetryChelsaVariable}
          />
        </div>
      )}
    </section>
  );
}
