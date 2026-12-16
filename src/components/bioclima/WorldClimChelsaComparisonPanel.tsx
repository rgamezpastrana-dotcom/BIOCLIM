import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileDown,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { generateWorldClimChelsaComparisonPdf } from '../../services/pdfReportService';
import type { BioclimPointResult, RasterSourceDiagnostics } from '../../types/bioclima';
import type { ChelsaPointQueryState } from '../../types/chelsa';
import type { BasemapId, SelectedLocation } from '../../types/geo';
import type { PdfDpiOption } from '../../types/pdf';
import {
  buildWorldClimChelsaComparisonRows,
  exportWorldClimChelsaComparisonCsv,
  WORLDCLIM_CHELSA_METHOD_WARNING,
} from '../../utils/sourceComparisonUtils';

interface WorldClimChelsaComparisonPanelProps {
  selectedLocation: SelectedLocation | null;
  worldclimDiagnostics: RasterSourceDiagnostics | null;
  worldclimPointResult: BioclimPointResult;
  chelsaDiagnostics: RasterSourceDiagnostics | null;
  chelsaPointResult: BioclimPointResult;
  chelsaQueryState: ChelsaPointQueryState;
  chelsaIsCogHosting: boolean;
  onRetryChelsaVariable: (bioNumber: number) => void;
  basemap: BasemapId;
  viewportZoom: number;
}

export function WorldClimChelsaComparisonPanel({
  selectedLocation,
  worldclimDiagnostics,
  worldclimPointResult,
  chelsaDiagnostics,
  chelsaPointResult,
  chelsaQueryState,
  chelsaIsCogHosting,
  onRetryChelsaVariable,
  basemap,
  viewportZoom,
}: WorldClimChelsaComparisonPanelProps) {
  const [pdfDpi, setPdfDpi] = useState<PdfDpiOption>(300);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfStatus, setPdfStatus] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const rows = useMemo(
    () => buildWorldClimChelsaComparisonRows(worldclimPointResult, chelsaPointResult),
    [worldclimPointResult, chelsaPointResult],
  );

  const failedChelsaBands = useMemo(
    () => (chelsaIsCogHosting ? chelsaQueryState.bands.filter((b) => b.status === 'error') : []),
    [chelsaIsCogHosting, chelsaQueryState.bands],
  );

  const validPairsCount = useMemo(
    () => rows.filter((r) => r.worldclimValue !== null && r.chelsaValue !== null).length,
    [rows],
  );

  const handleDownloadCsv = () => {
    if (!selectedLocation) return;
    exportWorldClimChelsaComparisonCsv(
      rows,
      selectedLocation.coordinates,
      selectedLocation.locality?.primaryName,
    );
  };

  const handleDownloadPdf = async () => {
    if (!selectedLocation || pdfLoading) return;
    setPdfLoading(true);
    setPdfError(null);
    setPdfStatus(`Generando comparativa a ${pdfDpi} DPI...`);
    try {
      await generateWorldClimChelsaComparisonPdf({
        selectedLocation,
        rows,
        worldclimDiagnostics,
        chelsaDiagnostics,
        pixel: worldclimPointResult.pixel ?? chelsaPointResult.pixel,
        basemap,
        viewportZoom,
        dpi: pdfDpi,
        onProgress: (msg) => setPdfStatus(msg),
      });
    } catch (err) {
      setPdfError(
        err instanceof Error ? err.message : 'No fue posible generar el PDF comparativo.',
      );
    } finally {
      setPdfLoading(false);
      setPdfStatus(null);
    }
  };

  return (
    <section className="p-4 space-y-4" aria-labelledby="results-source-comparison-heading">
      <div className="flex items-baseline justify-between gap-2">
        <h3
          id="results-source-comparison-heading"
          className="text-xs font-semibold text-slate-800 dark:text-slate-200"
        >
          Comparación WorldClim–CHELSA
        </h3>
        <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
          {validPairsCount}/19 pares
        </span>
      </div>

      {/* Advertencia metodológica obligatoria (§7) */}
      <div
        role="note"
        className="p-2.5 rounded-md bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 flex items-start gap-2 text-[11px] text-amber-950 dark:text-amber-200 leading-snug"
      >
        <AlertTriangle className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
        <p>{WORLDCLIM_CHELSA_METHOD_WARNING}</p>
      </div>

      {!selectedLocation && (
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          Seleccione un punto en el mapa o introduzca coordenadas manuales para contrastar
          simultáneamente WorldClim 2.1 (1970–2000) y CHELSA 2.1 (1981–2010) sobre la misma
          ubicación.
        </p>
      )}

      {selectedLocation && (
        <>
          {/* Aviso si WorldClim 2.1 aún no está cargado */}
          {worldclimPointResult.status === 'no-source' && (
            <div className="p-2.5 rounded-md bg-slate-50 dark:bg-[#0B1117] border border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                WorldClim 2.1 sin cargar:{' '}
              </span>
              cargue <span className="font-mono">MEX_wc2.1_30s_bio.tif</span> en el panel izquierdo
              para completar la columna WorldClim y calcular diferencias. Mientras tanto, CHELSA 2.1
              ya se consulta de forma directa.
            </div>
          )}

          {/* Barra de progreso CHELSA 19 variables */}
          {chelsaIsCogHosting && chelsaQueryState.status === 'loading' && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-700 dark:text-teal-400" />
                  <span>Consultando CHELSA 2.1 COG...</span>
                </span>
                <span className="font-mono tabular-nums font-medium text-slate-800 dark:text-slate-200">
                  {chelsaQueryState.completedCount}/19
                </span>
              </div>
              <div className="h-1.5 w-full bg-slate-200 dark:bg-slate-800 rounded overflow-hidden">
                <div
                  className="h-full bg-teal-600 dark:bg-teal-500 transition-all duration-150"
                  style={{ width: `${Math.round((chelsaQueryState.completedCount / 19) * 100)}%` }}
                />
              </div>
            </div>
          )}

          {/* Reintento individual si alguna variable CHELSA falló */}
          {failedChelsaBands.length > 0 && (
            <div className="p-2.5 rounded-md bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/70 space-y-1.5 text-[11px]">
              <p className="font-semibold text-rose-900 dark:text-rose-200">
                {failedChelsaBands.length} variable(s) CHELSA con error de lectura:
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

          {/* Controles de exportación CSV y PDF 300/600 DPI */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadCsv}
                className="flex-1 h-8 px-2.5 inline-flex items-center justify-center gap-1.5 text-[11.5px] font-medium text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>Exportar CSV</span>
              </button>

              <div
                role="group"
                aria-label="Resolución del PDF comparativo"
                className="inline-flex p-0.5 bg-slate-100 dark:bg-[#0B1117] border border-slate-200 dark:border-slate-800 rounded shrink-0"
              >
                {([300, 600] as const).map((dpiOpt) => (
                  <button
                    key={dpiOpt}
                    type="button"
                    disabled={pdfLoading}
                    onClick={() => setPdfDpi(dpiOpt)}
                    className={`h-6 px-2 text-[10.5px] font-mono tabular-nums font-medium rounded transition-colors cursor-pointer ${
                      pdfDpi === dpiOpt
                        ? 'bg-white dark:bg-[#1A2431] text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {dpiOpt} DPI
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              disabled={pdfLoading}
              onClick={() => void handleDownloadPdf()}
              className="w-full h-9 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-60 rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              {pdfLoading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span>Generando PDF ({pdfDpi} DPI)...</span>
                </>
              ) : (
                <>
                  <FileDown className="w-3.5 h-3.5 shrink-0" />
                  <span>Descargar PDF comparativo ({pdfDpi} DPI)</span>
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

          {/* Tabla comparativa lado a lado (19 variables) */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
            <table className="w-full text-left border-collapse text-[11px]">
              <thead>
                <tr className="bg-slate-50 dark:bg-[#0B1117] border-b border-slate-200 dark:border-slate-800 text-[10px] font-semibold text-slate-600 dark:text-slate-400">
                  <th className="py-1.5 pl-2 pr-1">BIO</th>
                  <th className="py-1.5 px-1 text-right">WorldClim</th>
                  <th className="py-1.5 px-1 text-right">CHELSA</th>
                  <th className="py-1.5 px-1 text-right">Δ abs.</th>
                  <th className="py-1.5 pl-1 pr-2 text-right">Δ %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {rows.map((row) => {
                  const wcText =
                    row.worldclimValue !== null
                      ? row.worldclimValue.toFixed(row.decimals)
                      : row.worldclimStatus === 'nodata'
                        ? 'NoData'
                        : '—';
                  const chText =
                    row.chelsaValue !== null
                      ? row.chelsaValue.toFixed(row.decimals)
                      : row.chelsaStatus === 'nodata'
                        ? 'NoData'
                        : '—';
                  const diffText =
                    row.absoluteDiff !== null
                      ? `${row.absoluteDiff > 0 ? '+' : ''}${row.absoluteDiff.toFixed(row.decimals)}`
                      : '—';
                  const pctText =
                    row.percentDiff !== null
                      ? `${row.percentDiff > 0 ? '+' : ''}${row.percentDiff.toFixed(1)}%`
                      : row.percentDiffAllowed
                        ? '—'
                        : 'N/A';

                  return (
                    <tr
                      key={row.code}
                      className="align-top hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                    >
                      <td className="py-2 pl-2 pr-1">
                        <div className="flex items-baseline gap-1">
                          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {row.code}
                          </span>
                          <span className="font-mono text-[9.5px] text-slate-500 dark:text-slate-400">
                            {row.unit}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-600 dark:text-slate-400 leading-tight mt-0.5">
                          {row.shortLabel}
                        </div>
                        <div
                          className="text-[9.5px] text-slate-500 dark:text-slate-500 leading-tight mt-0.5"
                          title={row.comparabilityNote}
                        >
                          {row.homologated ? 'Homologado · ' : ''}
                          {row.comparabilityNote}
                        </div>
                      </td>
                      <td className="py-2 px-1 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {wcText}
                      </td>
                      <td className="py-2 px-1 text-right font-mono tabular-nums text-slate-900 dark:text-slate-50 font-medium whitespace-nowrap">
                        {chText}
                      </td>
                      <td
                        className={`py-2 px-1 text-right font-mono tabular-nums whitespace-nowrap ${
                          row.absoluteDiff === null
                            ? 'text-slate-400'
                            : row.absoluteDiff > 0
                              ? 'text-amber-700 dark:text-amber-400'
                              : row.absoluteDiff < 0
                                ? 'text-sky-700 dark:text-sky-400'
                                : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {diffText}
                      </td>
                      <td
                        title={row.percentDiffNote}
                        className="py-2 pl-1 pr-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap"
                      >
                        {pctText}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-snug">
            Δ abs. = CHELSA 2.1 − WorldClim 2.1 en unidad homologada. La columna Δ % solo se
            calcula para variables de precipitación en mm con WorldClim &gt; 0; se omite (N/A) para
            temperaturas en °C e índices no proporcionales.
          </p>
        </>
      )}
    </section>
  );
}
