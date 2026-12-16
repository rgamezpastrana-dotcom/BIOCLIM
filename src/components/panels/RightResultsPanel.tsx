import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Crosshair,
  FileDown,
  Loader2,
  PanelRightClose,
  Trash2,
  Undo2,
} from 'lucide-react';
import { BASEMAP_CONFIGS } from '../../config/basemaps';
import { generatePointBioclimPdf } from '../../services/pdfReportService';
import type { PdfDpiOption } from '../../types/pdf';
import type {
  BioclimPointResult,
  RasterSourceDiagnostics,
  RemoteProbeDiagnostics,
} from '../../types/bioclima';
import type {
  ChelsaConnectivityProbe,
  ChelsaPointQueryState,
  ClimateSourceMode,
} from '../../types/chelsa';
import type {
  BasemapId,
  MapToolMode,
  MapViewportState,
  MeasurementState,
  SelectedLocation,
  SelectionSource,
} from '../../types/geo';
import {
  computePolygonMetrics,
  computePolylineMetrics,
  decimalToDMS,
  formatAreaPrimary,
  formatDecimalCoord,
  formatDistance,
  latLngToUTM,
} from '../../utils/geodesy';
import { BioclimPointResults } from '../bioclima/BioclimPointResults';
import { SourceDiagnosticsPanel } from '../bioclima/SourceDiagnosticsPanel';
import { WorldClimChelsaComparisonPanel } from '../bioclima/WorldClimChelsaComparisonPanel';

interface RightResultsPanelProps {
  isOpen: boolean;
  basemap: BasemapId;
  viewport: MapViewportState;
  toolMode: MapToolMode;
  selectedLocation: SelectedLocation | null;
  measurement: MeasurementState;
  onClose: () => void;
  onCenterOnPoint: () => void;
  onClearPoint: () => void;
  onUndoMeasurementVertex: () => void;
  onFinishMeasurement: () => void;
  onClearMeasurement: () => void;
  // Fuente climática activa y resultados
  climateSource: ClimateSourceMode;
  bioclimDiagnostics: RasterSourceDiagnostics | null;
  bioclimRemoteProbe: RemoteProbeDiagnostics | null;
  bioclimPointResult: BioclimPointResult;
  worldclimDiagnostics: RasterSourceDiagnostics | null;
  worldclimPointResult: BioclimPointResult;
  chelsaDiagnostics: RasterSourceDiagnostics | null;
  chelsaPointResult: BioclimPointResult;
  chelsaQueryState: ChelsaPointQueryState;
  chelsaIsCogHosting: boolean;
  chelsaBio1Probe: ChelsaConnectivityProbe | null;
  onRetryChelsaVariable: (bioNumber: number) => void;
  showPixelExtent: boolean;
  onTogglePixelExtent: () => void;
  onZoomToPixel: (bounds: [[number, number], [number, number]]) => void;
}

const SOURCE_LABELS: Record<SelectionSource, string> = {
  'map-click': 'Clic en el mapa',
  'manual-input': 'Ingreso manual',
  'locality-search': 'Búsqueda de localidad',
  'marker-drag': 'Ajuste del marcador',
};

export function RightResultsPanel({
  isOpen,
  basemap,
  viewport,
  toolMode,
  selectedLocation,
  measurement,
  onClose,
  onCenterOnPoint,
  onClearPoint,
  onUndoMeasurementVertex,
  onFinishMeasurement,
  onClearMeasurement,
  climateSource,
  bioclimDiagnostics,
  bioclimRemoteProbe,
  bioclimPointResult,
  worldclimDiagnostics,
  worldclimPointResult,
  chelsaDiagnostics,
  chelsaPointResult,
  chelsaQueryState,
  chelsaIsCogHosting,
  chelsaBio1Probe,
  onRetryChelsaVariable,
  showPixelExtent,
  onTogglePixelExtent,
  onZoomToPixel,
}: RightResultsPanelProps) {
  const [copied, setCopied] = useState(false);
  const [pdfDpi, setPdfDpi] = useState<PdfDpiOption>(300);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfStatus, setPdfStatus] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);

  useEffect(() => {
    setCopied(false);
    setPdfError(null);
  }, [selectedLocation?.coordinates.lat, selectedLocation?.coordinates.lng]);

  if (!isOpen) return null;

  const dms = selectedLocation ? decimalToDMS(selectedLocation.coordinates) : null;
  const utm = selectedLocation ? latLngToUTM(selectedLocation.coordinates) : null;

  const showMeasurementSection =
    toolMode === 'measure-distance' ||
    toolMode === 'measure-area' ||
    measurement.vertices.length > 0;

  const distanceMetrics =
    measurement.type === 'distance' ? computePolylineMetrics(measurement.vertices) : null;
  const polygonMetrics =
    measurement.type === 'area' ? computePolygonMetrics(measurement.vertices) : null;

  const handleCopyCoordinates = async () => {
    if (!selectedLocation) return;
    const text = `${formatDecimalCoord(selectedLocation.coordinates.lat, 6)}, ${formatDecimalCoord(
      selectedLocation.coordinates.lng,
      6,
    )}`;

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Respaldo si el portapapeles no está disponible en el contexto
      setCopied(false);
    }
  };

  const handleExportPointPdf = async () => {
    if (!selectedLocation || pdfLoading) return;
    setPdfLoading(true);
    setPdfError(null);
    setPdfStatus(`Preparando informe a ${pdfDpi} DPI...`);
    try {
      await generatePointBioclimPdf({
        selectedLocation,
        pointResult: bioclimPointResult,
        diagnostics: bioclimDiagnostics,
        basemap,
        viewportZoom: viewport.zoom,
        dpi: pdfDpi,
        onProgress: (msg) => setPdfStatus(msg),
      });
    } catch (err) {
      setPdfError(
        err instanceof Error ? err.message : 'No fue posible generar el informe PDF del punto.',
      );
    } finally {
      setPdfLoading(false);
      setPdfStatus(null);
    }
  };

  const activeBasemapConfig = BASEMAP_CONFIGS[basemap];
  const minVerticesToFinish = measurement.type === 'area' ? 3 : 2;
  const canFinishMeasurement =
    !measurement.isFinished && measurement.vertices.length >= minVerticesToFinish;

  return (
    <aside
      aria-label="Panel derecho de resultados"
      className="fixed lg:static inset-y-[52px] right-0 z-20 w-[340px] lg:w-[376px] xl:w-[428px] shrink-0 h-[calc(100vh-52px)] lg:h-full flex flex-col bg-white dark:bg-[#111822] border-l border-slate-200 dark:border-slate-800"
    >
      {/* Encabezado del panel */}
      <div className="h-11 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
        <h2 className="text-[13px] font-semibold text-slate-900 dark:text-slate-100">
          Resultados cartográficos
        </h2>
        <button
          type="button"
          onClick={onClose}
          title="Plegar panel de resultados"
          aria-label="Plegar panel de resultados"
          className="w-8 h-8 inline-flex items-center justify-center rounded text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-teal-600"
        >
          <PanelRightClose className="w-4 h-4" />
        </button>
      </div>

      {/* Contenido desplazable */}
      <div className="flex-1 overflow-y-auto bioclima-scroll divide-y divide-slate-200 dark:divide-slate-800">
        {/* 1. Información del punto seleccionado */}
        <section className="p-4 space-y-4" aria-labelledby="results-selected-point">
          <div className="flex items-center justify-between gap-2">
            <h3
              id="results-selected-point"
              className="text-xs font-semibold text-slate-800 dark:text-slate-200"
            >
              Punto seleccionado
            </h3>
            {selectedLocation && (
              <button
                type="button"
                onClick={handleCopyCoordinates}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:text-teal-900 dark:hover:text-teal-300 transition-colors cursor-pointer whitespace-nowrap"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copiar WGS 84</span>
                  </>
                )}
              </button>
            )}
          </div>

          {!selectedLocation ? (
            <div className="py-2 space-y-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              <p className="text-slate-800 dark:text-slate-200 font-medium">
                Ningún punto seleccionado
              </p>
              <p>
                Haga clic sobre cualquier sitio del mapa, introduzca coordenadas manuales o busque
                una localidad para consultar su georreferencia en WGS 84, GMS y UTM.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Metadatos de selección en texto limpio */}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                <span>Origen: {SOURCE_LABELS[selectedLocation.source]}</span>
                <span aria-hidden="true">·</span>
                <span>EPSG:4326</span>
              </div>

              {/* Coordenadas decimales principales */}
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                    Latitud
                  </span>
                  <div className="mt-0.5 flex items-baseline">
                    <span
                      data-testid="selected-lat-value"
                      className="text-base font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-50"
                    >
                      {formatDecimalCoord(selectedLocation.coordinates.lat, 6)}
                    </span>
                    <span className="ml-1 text-[11px] font-mono text-slate-400">°</span>
                  </div>
                </div>

                <div>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                    Longitud
                  </span>
                  <div className="mt-0.5 flex items-baseline">
                    <span
                      data-testid="selected-lng-value"
                      className="text-base font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-50"
                    >
                      {formatDecimalCoord(selectedLocation.coordinates.lng, 6)}
                    </span>
                    <span className="ml-1 text-[11px] font-mono text-slate-400">°</span>
                  </div>
                </div>
              </div>

              {/* Conversión GMS y UTM */}
              <dl className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800/80 text-xs">
                {dms && (
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-slate-500 dark:text-slate-400 shrink-0">Formato GMS</dt>
                    <dd className="font-mono tabular-nums text-right text-slate-800 dark:text-slate-200 text-[11.5px]">
                      <div>{dms.formattedLat}</div>
                      <div>{dms.formattedLng}</div>
                    </dd>
                  </div>
                )}

                {utm ? (
                  <>
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-slate-500 dark:text-slate-400 shrink-0">Zona UTM</dt>
                      <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200 text-[11.5px]">
                        {utm.zone}
                        {utm.band} ({utm.hemisphere === 'N' ? 'Norte' : 'Sur'})
                      </dd>
                    </div>
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-slate-500 dark:text-slate-400 shrink-0">UTM Este / Norte</dt>
                      <dd className="font-mono tabular-nums text-right text-slate-800 dark:text-slate-200 text-[11.5px]">
                        <div>
                          {utm.easting.toLocaleString('es-MX', {
                            minimumFractionDigits: 1,
                            maximumFractionDigits: 1,
                          })}{' '}
                          m E
                        </div>
                        <div>
                          {utm.northing.toLocaleString('es-MX', {
                            minimumFractionDigits: 1,
                            maximumFractionDigits: 1,
                          })}{' '}
                          m N
                        </div>
                      </dd>
                    </div>
                  </>
                ) : (
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-slate-500 dark:text-slate-400 shrink-0">Proyección UTM</dt>
                    <dd className="text-right text-slate-500 dark:text-slate-400 text-[11.5px]">
                      Fuera de rango UTM (80° S – 84° N)
                    </dd>
                  </div>
                )}
              </dl>

              {/* Referencia geográfica (Geocodificación inversa) */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 space-y-1.5">
                <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Referencia geográfica
                </span>

                {selectedLocation.localityStatus === 'loading' && (
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-600 dark:text-teal-400" />
                    <span>Consultando localidad cercana...</span>
                  </div>
                )}

                {selectedLocation.localityStatus === 'loaded' && selectedLocation.locality && (
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-slate-900 dark:text-slate-100 leading-snug">
                      {selectedLocation.locality.primaryName}
                    </p>
                    <p className="text-[11.5px] text-slate-600 dark:text-slate-400 leading-relaxed">
                      {selectedLocation.locality.displayName}
                    </p>
                  </div>
                )}

                {selectedLocation.localityStatus === 'not-found' && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Sin localidad administrativa registrada en este punto (zona marítima o remota).
                  </p>
                )}

                {selectedLocation.localityStatus === 'error' && (
                  <p className="text-xs text-amber-700 dark:text-amber-400">
                    {selectedLocation.localityError ||
                      'Referencia toponímica no disponible temporalmente.'}
                  </p>
                )}
              </div>

              {/* Acciones del punto seleccionado */}
              <div className="pt-1 flex items-center gap-2">
                <button
                  type="button"
                  onClick={onCenterOnPoint}
                  className="flex-1 h-9 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 rounded-md transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-teal-600"
                >
                  <Crosshair className="w-3.5 h-3.5 shrink-0" />
                  <span>Centrar mapa</span>
                </button>
                <button
                  type="button"
                  onClick={onClearPoint}
                  className="h-9 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 rounded-md transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-teal-600"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Limpiar</span>
                </button>
              </div>

              {/* Exportación a PDF (300 / 600 DPI) con mapa de ubicación y tabla BIO1–BIO19 */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                    Informe PDF del punto
                  </span>
                  <div
                    role="group"
                    aria-label="Resolución del informe PDF puntual"
                    className="inline-flex p-0.5 bg-slate-100 dark:bg-[#0B1117] border border-slate-200 dark:border-slate-800 rounded"
                  >
                    {([300, 600] as const).map((dpiOption) => (
                      <button
                        key={dpiOption}
                        type="button"
                        disabled={pdfLoading}
                        onClick={() => setPdfDpi(dpiOption)}
                        className={`h-6 px-2 text-[10.5px] font-mono tabular-nums font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                          pdfDpi === dpiOption
                            ? 'bg-white dark:bg-[#1A2431] text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {dpiOption} DPI
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={pdfLoading}
                  onClick={() => void handleExportPointPdf()}
                  className="w-full h-9 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-60 rounded-md transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-teal-600"
                >
                  {pdfLoading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      <span>Generando PDF ({pdfDpi} DPI)...</span>
                    </>
                  ) : (
                    <>
                      <FileDown className="w-3.5 h-3.5 shrink-0" />
                      <span>Descargar PDF con tabla y mapa</span>
                    </>
                  )}
                </button>

                {pdfStatus && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{pdfStatus}</p>
                )}
                {pdfError && (
                  <p role="alert" className="text-[11px] text-rose-700 dark:text-rose-400">
                    {pdfError}
                  </p>
                )}
              </div>
            </div>
          )}
        </section>

        {/* 1b. Caracterización bioclimática por punto o Comparación WorldClim–CHELSA */}
        {climateSource === 'compare-sources' ? (
          <WorldClimChelsaComparisonPanel
            selectedLocation={selectedLocation}
            worldclimDiagnostics={worldclimDiagnostics}
            worldclimPointResult={worldclimPointResult}
            chelsaDiagnostics={chelsaDiagnostics}
            chelsaPointResult={chelsaPointResult}
            chelsaQueryState={chelsaQueryState}
            chelsaIsCogHosting={chelsaIsCogHosting}
            onRetryChelsaVariable={onRetryChelsaVariable}
            basemap={basemap}
            viewportZoom={viewport.zoom}
          />
        ) : (
          <BioclimPointResults
            diagnostics={bioclimDiagnostics}
            pointResult={bioclimPointResult}
            selectedLocation={selectedLocation}
            chelsaQueryState={
              climateSource === 'chelsa' && chelsaIsCogHosting ? chelsaQueryState : null
            }
            onRetryChelsaVariable={
              climateSource === 'chelsa' && chelsaIsCogHosting ? onRetryChelsaVariable : undefined
            }
            showPixelExtent={showPixelExtent}
            onTogglePixelExtent={onTogglePixelExtent}
            onZoomToPixel={onZoomToPixel}
          />
        )}

        {/* 1c. Panel de diagnóstico de la fuente de información */}
        <SourceDiagnosticsPanel
          diagnostics={bioclimDiagnostics}
          remoteProbe={bioclimRemoteProbe}
          chelsaBio1Probe={chelsaBio1Probe}
        />

        {/* 2. Resultados de medición de distancias y superficies */}
        {showMeasurementSection && (
          <section className="p-4 space-y-3.5" aria-labelledby="results-measurement">
            <div className="flex items-baseline justify-between gap-2">
              <h3
                id="results-measurement"
                className="text-xs font-semibold text-slate-800 dark:text-slate-200"
              >
                {measurement.type === 'area' ? 'Medición de superficie' : 'Medición de distancia'}
              </h3>
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {measurement.vertices.length} vértices ·{' '}
                {measurement.isFinished ? 'Finalizada' : 'En curso'}
              </span>
            </div>

            {measurement.type === 'distance' && distanceMetrics && (
              <div className="space-y-3">
                {measurement.vertices.length < 2 ? (
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Seleccione al menos dos puntos sobre el mapa para calcular la distancia
                    geodésica acumulada.
                  </p>
                ) : (
                  <>
                    <div>
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                        Distancia total geodésica
                      </span>
                      {(() => {
                        const primary = formatDistance(distanceMetrics.totalMeters);
                        return (
                          <div className="mt-0.5 flex items-baseline">
                            <span
                              data-testid="measurement-distance-total"
                              className="text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-50"
                            >
                              {primary.value}
                            </span>
                            <span className="ml-1.5 text-xs font-mono text-slate-500 dark:text-slate-400">
                              {primary.unit}
                            </span>
                          </div>
                        );
                      })()}
                      <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                        {distanceMetrics.totalMeters.toLocaleString('es-MX', {
                          maximumFractionDigits: 1,
                        })}{' '}
                        m
                      </p>
                    </div>

                    {/* Desglose por segmentos */}
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80">
                      <table className="w-full text-[11.5px] font-mono tabular-nums">
                        <thead>
                          <tr className="text-left text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                            <th className="pb-1.5 font-medium">Tramo</th>
                            <th className="pb-1.5 font-medium text-right">Longitud</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                          {distanceMetrics.segments.map((seg) => {
                            const formatted = formatDistance(seg.distanceMeters);
                            return (
                              <tr key={`${seg.fromIndex}-${seg.toIndex}`}>
                                <td className="py-1.5 text-slate-600 dark:text-slate-300">
                                  V{seg.fromIndex + 1} → V{seg.toIndex + 1}
                                </td>
                                <td className="py-1.5 text-right text-slate-900 dark:text-slate-100">
                                  {formatted.value} {formatted.unit}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            )}

            {measurement.type === 'area' && polygonMetrics && (
              <div className="space-y-3">
                {measurement.vertices.length < 3 ? (
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Marque al menos tres vértices en el mapa para cerrar el polígono y calcular la
                    superficie y el perímetro.
                  </p>
                ) : (
                  <>
                    <div>
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                        Superficie geodésica estimada
                      </span>
                      {(() => {
                        const primary = formatAreaPrimary(polygonMetrics.areaSqMeters);
                        return (
                          <div className="mt-0.5 flex items-baseline">
                            <span
                              data-testid="measurement-area-total"
                              className="text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-50"
                            >
                              {primary.value}
                            </span>
                            <span className="ml-1.5 text-xs font-mono text-slate-500 dark:text-slate-400">
                              {primary.unit}
                            </span>
                          </div>
                        );
                      })()}
                    </div>

                    <dl className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800/80 text-xs">
                      <div className="flex items-baseline justify-between gap-2">
                        <dt className="text-slate-500 dark:text-slate-400">Kilómetros cuadrados</dt>
                        <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                          {polygonMetrics.areaSqKm.toLocaleString('es-MX', {
                            minimumFractionDigits: 3,
                            maximumFractionDigits: 3,
                          })}{' '}
                          km²
                        </dd>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <dt className="text-slate-500 dark:text-slate-400">Hectáreas</dt>
                        <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                          {polygonMetrics.hectares.toLocaleString('es-MX', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}{' '}
                          ha
                        </dd>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <dt className="text-slate-500 dark:text-slate-400">Metros cuadrados</dt>
                        <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                          {polygonMetrics.areaSqMeters.toLocaleString('es-MX', {
                            maximumFractionDigits: 0,
                          })}{' '}
                          m²
                        </dd>
                      </div>
                      <div className="flex items-baseline justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800/60">
                        <dt className="text-slate-500 dark:text-slate-400">Perímetro</dt>
                        <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100 font-medium">
                          {(() => {
                            const p = formatDistance(polygonMetrics.perimeterMeters);
                            return `${p.value} ${p.unit}`;
                          })()}
                        </dd>
                      </div>
                    </dl>
                  </>
                )}
              </div>
            )}

            {/* Controles de gestión de la medición */}
            {measurement.vertices.length > 0 && (
              <div className="pt-1 flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={onUndoMeasurementVertex}
                  className="h-8 px-2.5 inline-flex items-center gap-1 text-[11.5px] font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 rounded transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>Deshacer vértice</span>
                </button>

                {canFinishMeasurement && (
                  <button
                    type="button"
                    onClick={onFinishMeasurement}
                    className="h-8 px-2.5 inline-flex items-center gap-1 text-[11.5px] font-medium text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/60 hover:bg-teal-100 dark:hover:bg-teal-900/60 border border-teal-200 dark:border-teal-800 rounded transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Finalizar</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onClearMeasurement}
                  className="h-8 px-2.5 inline-flex items-center gap-1 text-[11.5px] font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 rounded transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Borrar</span>
                </button>
              </div>
            )}
          </section>
        )}

        {/* 3. Contexto cartográfico actual */}
        <section className="p-4 space-y-2.5" aria-labelledby="results-map-context">
          <h3
            id="results-map-context"
            className="text-xs font-semibold text-slate-800 dark:text-slate-200"
          >
            Contexto cartográfico
          </h3>

          <dl className="space-y-1.5 text-xs">
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-slate-500 dark:text-slate-400">Mapa base</dt>
              <dd className="text-slate-800 dark:text-slate-200 font-medium text-right">
                {activeBasemapConfig.name}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-slate-500 dark:text-slate-400">Servicio</dt>
              <dd className="text-slate-700 dark:text-slate-300 text-right">
                {activeBasemapConfig.provider}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-slate-500 dark:text-slate-400">Referencia espacial</dt>
              <dd className="font-mono text-[11.5px] text-slate-700 dark:text-slate-300 text-right">
                WGS 84 · EPSG:4326
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-slate-500 dark:text-slate-400">Centro de vista</dt>
              <dd className="font-mono tabular-nums text-[11.5px] text-slate-700 dark:text-slate-300 text-right">
                {formatDecimalCoord(viewport.center.lat, 4)}°,{' '}
                {formatDecimalCoord(viewport.center.lng, 4)}°
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-slate-500 dark:text-slate-400">Nivel de acercamiento</dt>
              <dd className="font-mono tabular-nums text-[11.5px] text-slate-700 dark:text-slate-300 text-right">
                Zoom {viewport.zoom}
              </dd>
            </div>
          </dl>
        </section>
      </div>
    </aside>
  );
}
