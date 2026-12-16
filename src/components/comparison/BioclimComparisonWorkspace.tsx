import { useMemo, useState } from 'react';
import { ArrowLeft, Download, FileDown, Loader2 } from 'lucide-react';
import {
  BIOCLIM_VARIABLES,
  PLUVIOMETRIC_VARIABLES,
  THERMAL_VARIABLES,
} from '../../config/worldclim';
import { generateComparisonBioclimPdf } from '../../services/pdfReportService';
import type {
  BioclimLocalityRecord,
  ComparisonViewTab,
  DistanceMetric,
  NormalizationMethod,
} from '../../types/comparison';
import type { BasemapId } from '../../types/geo';
import type { PdfDpiOption } from '../../types/pdf';
import {
  computeBioclimaticDistanceMatrix,
  computeDifferenceMatrix,
  computeTransformedMatrix,
} from '../../utils/bioclimStats';
import { downloadCsvFile } from '../../utils/exportUtils';
import { formatDecimalCoord } from '../../utils/geodesy';
import {
  BioclimaticProfileChart,
  BioclimaticRadarChart,
  VariableBarChart,
} from './ComparisonCharts';
import {
  BioclimaticHeatmap,
  DifferenceMatrixView,
  DistanceMatrixView,
} from './ComparisonMatrices';

interface BioclimComparisonWorkspaceProps {
  isOpen: boolean;
  isDark: boolean;
  basemap: BasemapId;
  localities: BioclimLocalityRecord[];
  selectedVariableCodes: string[];
  normalization: NormalizationMethod;
  distanceMetric: DistanceMetric;
  onClose: () => void;
  onToggleVariable: (code: string) => void;
  onApplyPreset: (preset: 'all' | 'thermal' | 'pluviometric' | 'key') => void;
  onNormalizationChange: (method: NormalizationMethod) => void;
  onDistanceMetricChange: (metric: DistanceMetric) => void;
}

const VIEW_TABS: { id: ComparisonViewTab; label: string }[] = [
  { id: 'table', label: 'Tabla comparativa' },
  { id: 'bars', label: 'Barras por variable' },
  { id: 'profiles', label: 'Perfiles bioclimáticos' },
  { id: 'heatmap', label: 'Matriz de calor' },
  { id: 'radar', label: 'Diagrama de radar' },
  { id: 'differences', label: 'Matriz de diferencias' },
  { id: 'distances', label: 'Distancias bioclimáticas' },
];

export function BioclimComparisonWorkspace({
  isOpen,
  isDark,
  basemap,
  localities,
  selectedVariableCodes,
  normalization,
  distanceMetric,
  onClose,
  onToggleVariable,
  onApplyPreset,
  onNormalizationChange,
  onDistanceMetricChange,
}: BioclimComparisonWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<ComparisonViewTab>('table');
  const [tableScaleMode, setTableScaleMode] = useState<'raw' | 'transformed'>('raw');
  const [singleVariableCode, setSingleVariableCode] = useState<string>('BIO1');
  const [pdfDpi, setPdfDpi] = useState<PdfDpiOption>(300);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfStatus, setPdfStatus] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const effectiveSingleCode = selectedVariableCodes.includes(singleVariableCode)
    ? singleVariableCode
    : selectedVariableCodes[0] ?? 'BIO1';

  const selectedVars = useMemo(
    () => BIOCLIM_VARIABLES.filter((v) => selectedVariableCodes.includes(v.code)),
    [selectedVariableCodes],
  );

  const transformed = useMemo(
    () => computeTransformedMatrix(localities, selectedVariableCodes, normalization),
    [localities, selectedVariableCodes, normalization],
  );

  const differenceMatrix = useMemo(
    () => computeDifferenceMatrix(localities, effectiveSingleCode),
    [localities, effectiveSingleCode],
  );

  const distanceMatrix = useMemo(
    () =>
      computeBioclimaticDistanceMatrix(
        localities,
        selectedVariableCodes,
        transformed,
        distanceMetric,
      ),
    [localities, selectedVariableCodes, transformed, distanceMetric],
  );

  if (!isOpen) return null;

  const methodLabel =
    normalization === 'minmax'
      ? 'Normalización Min–Max [0, 1]'
      : 'Estandarización por puntuaciones Z';

  const handleDownloadComparativeTableCsv = () => {
    const isTransformed = tableScaleMode === 'transformed';
    const headers = [
      'Código',
      'Variable',
      'Grupo',
      'Unidad',
      ...localities.map((l) => `${l.code} - ${l.name}`),
      'Mínimo',
      'Máximo',
    ];

    const rows = selectedVars.map((spec) => {
      const stats = transformed.variableStats[spec.code];
      const locCells = localities.map((loc) => {
        if (isTransformed) {
          const tv = transformed.valuesByLocality[loc.id]?.[spec.code];
          return tv === null || tv === undefined ? 'NoData' : tv.toFixed(4);
        }
        const rv = loc.values[spec.code];
        return rv === null || rv === undefined ? 'NoData' : rv.toFixed(spec.decimals);
      });

      return [
        spec.code,
        spec.name,
        spec.group === 'thermal' ? 'Térmica' : 'Pluviométrica',
        isTransformed ? (normalization === 'minmax' ? 'Min-Max [0,1]' : 'Z') : spec.unit,
        ...locCells,
        stats?.min !== null && stats?.min !== undefined ? stats.min.toFixed(spec.decimals) : 'NoData',
        stats?.max !== null && stats?.max !== undefined ? stats.max.toFixed(spec.decimals) : 'NoData',
      ];
    });

    const localityMeta = localities.map(
      (l) =>
        `${l.code}: ${l.name} (${formatDecimalCoord(l.coordinates.lat, 5)}, ${formatDecimalCoord(
          l.coordinates.lng,
          5,
        )}) [${l.datasetName} ${l.climatePeriod}]`,
    );

    downloadCsvFile(
      `BIOCLIMA_tabla_comparativa_${isTransformed ? normalization : 'original'}.csv`,
      headers,
      rows,
      [
        `BIOCLIMA - Tabla comparativa de localidades (${isTransformed ? methodLabel : 'Valores originales'})`,
        ...localityMeta,
      ],
    );
  };

  const handleDownloadComparisonPdf = async () => {
    if (localities.length === 0 || pdfLoading) return;
    setPdfLoading(true);
    setPdfError(null);
    setPdfStatus(`Preparando informe comparativo a ${pdfDpi} DPI...`);
    try {
      await generateComparisonBioclimPdf({
        localities,
        selectedVariableCodes,
        normalization,
        distanceMetric,
        singleVariableCode: effectiveSingleCode,
        basemap,
        dpi: pdfDpi,
        onProgress: (msg) => setPdfStatus(msg),
      });
    } catch (err) {
      setPdfError(
        err instanceof Error
          ? err.message
          : 'No fue posible generar el informe PDF comparativo.',
      );
    } finally {
      setPdfLoading(false);
      setPdfStatus(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label="Espacio de comparación bioclimática de localidades"
      className="fixed inset-x-0 top-[52px] bottom-0 z-30 flex flex-col bg-slate-50 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100"
    >
      {/* Barra superior del módulo comparativo */}
      <div className="px-4 py-2.5 bg-white dark:bg-[#111822] border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>Volver al mapa</span>
          </button>

          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50 truncate">
              Comparación bioclimática de localidades
            </h2>
            <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {localities.length} localidades · {selectedVariableCodes.length} variables activas ·{' '}
              {methodLabel}
            </p>
          </div>
        </div>

        {/* Selector de transformación adimensional y exportación PDF 300/600 DPI */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
              Escala multivariada:
            </span>
            <div className="inline-flex p-0.5 bg-slate-100 dark:bg-[#0B1117] border border-slate-200 dark:border-slate-800 rounded-md">
              <button
                type="button"
                onClick={() => onNormalizationChange('minmax')}
                className={`h-7 px-2.5 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  normalization === 'minmax'
                    ? 'bg-white dark:bg-[#1A2431] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Min–Max [0, 1]
              </button>
              <button
                type="button"
                onClick={() => onNormalizationChange('zscore')}
                className={`h-7 px-2.5 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  normalization === 'zscore'
                    ? 'bg-white dark:bg-[#1A2431] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Puntuaciones Z
              </button>
            </div>
          </div>

          <div
            className="hidden sm:block w-px h-5 bg-slate-200 dark:bg-slate-800"
            aria-hidden="true"
          />

          <div className="flex items-center gap-1.5">
            <div
              role="group"
              aria-label="Resolución del informe PDF comparativo"
              className="inline-flex p-0.5 bg-slate-100 dark:bg-[#0B1117] border border-slate-200 dark:border-slate-800 rounded-md"
            >
              {([300, 600] as const).map((dpiOption) => (
                <button
                  key={dpiOption}
                  type="button"
                  disabled={pdfLoading}
                  onClick={() => setPdfDpi(dpiOption)}
                  className={`h-7 px-2 text-[11px] font-mono tabular-nums font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    pdfDpi === dpiOption
                      ? 'bg-white dark:bg-[#1A2431] text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {dpiOption} DPI
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={localities.length === 0 || pdfLoading}
              onClick={() => void handleDownloadComparisonPdf()}
              className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-50 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {pdfLoading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span>Generando PDF...</span>
                </>
              ) : (
                <>
                  <FileDown className="w-3.5 h-3.5 shrink-0" />
                  <span>Descargar informe PDF</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {(pdfStatus || pdfError) && (
        <div
          role={pdfError ? 'alert' : 'status'}
          className={`px-4 py-1.5 text-xs border-b shrink-0 ${
            pdfError
              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
              : 'bg-teal-50/70 dark:bg-teal-950/30 border-teal-200/80 dark:border-teal-900 text-teal-900 dark:text-teal-200'
          }`}
        >
          {pdfError || pdfStatus}
        </div>
      )}

      {/* Cuerpo principal: barra lateral de variables + panel de visualizaciones */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Columna de selección de variables participantes */}
        <aside className="w-full lg:w-[272px] shrink-0 bg-white dark:bg-[#111822] border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 p-4 overflow-y-auto bioclima-scroll space-y-4">
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Variables en comparación
              </h3>
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {selectedVariableCodes.length}/19
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onApplyPreset('all')}
                className="h-7 px-2 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 rounded cursor-pointer whitespace-nowrap"
              >
                Todas (19)
              </button>
              <button
                type="button"
                onClick={() => onApplyPreset('key')}
                className="h-7 px-2 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 rounded cursor-pointer whitespace-nowrap"
              >
                Clave (6)
              </button>
              <button
                type="button"
                onClick={() => onApplyPreset('thermal')}
                className="h-7 px-2 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 rounded cursor-pointer whitespace-nowrap"
              >
                Térmicas (11)
              </button>
              <button
                type="button"
                onClick={() => onApplyPreset('pluviometric')}
                className="h-7 px-2 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 rounded cursor-pointer whitespace-nowrap"
              >
                Pluviales (8)
              </button>
            </div>
          </div>

          <div className="space-y-3">
            <div className="space-y-1">
              <span className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                Térmicas (BIO1–BIO11)
              </span>
              {THERMAL_VARIABLES.map((v) => (
                <label
                  key={v.code}
                  className="flex items-center justify-between gap-2 py-0.5 text-xs cursor-pointer"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={selectedVariableCodes.includes(v.code)}
                      onChange={() => onToggleVariable(v.code)}
                      className="w-3.5 h-3.5 accent-teal-700 dark:accent-teal-500 cursor-pointer shrink-0"
                    />
                    <span className="font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-200 shrink-0">
                      {v.code}
                    </span>
                    <span className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                      {v.shortLabel}
                    </span>
                  </span>
                  <span className="text-[10px] font-mono text-slate-400 shrink-0">{v.unit}</span>
                </label>
              ))}
            </div>

            <div className="space-y-1 pt-2 border-t border-slate-100 dark:border-slate-800">
              <span className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                Pluviométricas (BIO12–BIO19)
              </span>
              {PLUVIOMETRIC_VARIABLES.map((v) => (
                <label
                  key={v.code}
                  className="flex items-center justify-between gap-2 py-0.5 text-xs cursor-pointer"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={selectedVariableCodes.includes(v.code)}
                      onChange={() => onToggleVariable(v.code)}
                      className="w-3.5 h-3.5 accent-teal-700 dark:accent-teal-500 cursor-pointer shrink-0"
                    />
                    <span className="font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-200 shrink-0">
                      {v.code}
                    </span>
                    <span className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                      {v.shortLabel}
                    </span>
                  </span>
                  <span className="text-[10px] font-mono text-slate-400 shrink-0">{v.unit}</span>
                </label>
              ))}
            </div>
          </div>
        </aside>

        {/* Área principal de pestañas analíticas y resultados */}
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
          {/* Pestañas de vistas comparativas */}
          <div
            role="tablist"
            aria-label="Vistas de comparación bioclimática"
            className="px-4 py-2 bg-white dark:bg-[#111822] border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto shrink-0"
          >
            {VIEW_TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(tab.id)}
                  className={`h-8 px-3 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-teal-700 dark:bg-teal-600 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Contenido activo */}
          <div className="flex-1 overflow-y-auto bioclima-scroll p-5 space-y-5">
            {localities.length < 2 && (
              <div className="p-3.5 rounded-md bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
                Se recomienda agregar al menos <strong>2 localidades</strong> sobre el mapa para
                obtener diferencias, distancias bioclimáticas y escalas comparativas significativas.
              </div>
            )}

            {/* VISTA 1: Tabla comparativa de las 19 variables */}
            {activeTab === 'table' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Tabla comparativa de variables bioclimáticas
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Cada fila conserva su unidad física propia (o escala normalizada equivalente).
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex p-0.5 bg-slate-100 dark:bg-[#111822] border border-slate-200 dark:border-slate-700 rounded-md">
                      <button
                        type="button"
                        onClick={() => setTableScaleMode('raw')}
                        className={`h-7 px-2.5 text-[11px] font-medium rounded cursor-pointer whitespace-nowrap ${
                          tableScaleMode === 'raw'
                            ? 'bg-white dark:bg-[#1A2431] text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        Valores originales
                      </button>
                      <button
                        type="button"
                        onClick={() => setTableScaleMode('transformed')}
                        className={`h-7 px-2.5 text-[11px] font-medium rounded cursor-pointer whitespace-nowrap ${
                          tableScaleMode === 'transformed'
                            ? 'bg-white dark:bg-[#1A2431] text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {normalization === 'minmax' ? 'Min–Max [0, 1]' : 'Puntuaciones Z'}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={handleDownloadComparativeTableCsv}
                      className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Descargar CSV</span>
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md bg-white dark:bg-[#111822]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-[#0B1117] border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        <th className="py-2.5 px-3">Código</th>
                        <th className="py-2.5 px-3 min-w-[200px]">Variable</th>
                        <th className="py-2.5 px-2.5">Unidad</th>
                        {localities.map((loc) => (
                          <th key={loc.id} className="py-2.5 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <span
                                aria-hidden="true"
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: loc.markerColor }}
                              />
                              <span>
                                {loc.code} · {loc.name}
                              </span>
                            </div>
                          </th>
                        ))}
                        <th className="py-2.5 px-3 text-right">Mín / Máx</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {selectedVars.map((spec) => {
                        const stats = transformed.variableStats[spec.code];
                        return (
                          <tr
                            key={spec.code}
                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                          >
                            <td className="py-2 px-3 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              {spec.code}
                            </td>
                            <td className="py-2 px-3 text-slate-800 dark:text-slate-200">
                              {spec.name}
                            </td>
                            <td className="py-2 px-2.5 font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                              {tableScaleMode === 'transformed'
                                ? normalization === 'minmax'
                                  ? '[0, 1]'
                                  : 'Z'
                                : spec.unit}
                            </td>
                            {localities.map((loc) => {
                              if (tableScaleMode === 'transformed') {
                                const tv = transformed.valuesByLocality[loc.id]?.[spec.code];
                                return (
                                  <td
                                    key={loc.id}
                                    className="py-2 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap"
                                  >
                                    {tv === null || tv === undefined ? (
                                      <span className="italic text-amber-700 dark:text-amber-400">
                                        NoData
                                      </span>
                                    ) : (
                                      tv.toFixed(3)
                                    )}
                                  </td>
                                );
                              }

                              const rv = loc.values[spec.code];
                              const status = loc.valueStatuses[spec.code];
                              return (
                                <td
                                  key={loc.id}
                                  className="py-2 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap"
                                >
                                  {rv === null || rv === undefined ? (
                                    <span className="italic text-amber-700 dark:text-amber-400">
                                      NoData
                                    </span>
                                  ) : (
                                    <span>
                                      {rv.toLocaleString('es-MX', {
                                        minimumFractionDigits: spec.decimals,
                                        maximumFractionDigits: spec.decimals,
                                      })}
                                      {status === 'zero' && (
                                        <span className="ml-1 text-[10px] text-teal-700 dark:text-teal-400">
                                          (0)
                                        </span>
                                      )}
                                    </span>
                                  )}
                                </td>
                              );
                            })}
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                              {stats && stats.min !== null && stats.max !== null
                                ? `${stats.min.toFixed(spec.decimals)} / ${stats.max.toFixed(
                                    spec.decimals,
                                  )}`
                                : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* VISTA 2: Gráficos de barras por variable */}
            {activeTab === 'bars' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <label
                    htmlFor="comparison-bar-var-select"
                    className="text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Variable representada:
                  </label>
                  <select
                    id="comparison-bar-var-select"
                    value={effectiveSingleCode}
                    onChange={(e) => setSingleVariableCode(e.target.value)}
                    className="h-9 px-3 text-xs bg-white dark:bg-[#111822] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md cursor-pointer"
                  >
                    {selectedVars.map((v) => (
                      <option key={v.code} value={v.code}>
                        {v.code} — {v.name} ({v.unit})
                      </option>
                    ))}
                  </select>
                </div>

                <VariableBarChart
                  localities={localities}
                  variableCode={effectiveSingleCode}
                  isDark={isDark}
                />
              </div>
            )}

            {/* VISTA 3: Perfiles bioclimáticos */}
            {activeTab === 'profiles' && (
              <BioclimaticProfileChart
                localities={localities}
                variableCodes={selectedVariableCodes}
                transformed={transformed}
                isDark={isDark}
              />
            )}

            {/* VISTA 4: Matriz de calor */}
            {activeTab === 'heatmap' && (
              <BioclimaticHeatmap
                localities={localities}
                variableCodes={selectedVariableCodes}
                transformed={transformed}
                isDark={isDark}
              />
            )}

            {/* VISTA 5: Diagrama de radar */}
            {activeTab === 'radar' && (
              <BioclimaticRadarChart
                localities={localities}
                variableCodes={selectedVariableCodes}
                transformed={transformed}
                isDark={isDark}
              />
            )}

            {/* VISTA 6: Matriz de diferencias */}
            {activeTab === 'differences' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <label
                    htmlFor="comparison-diff-var-select"
                    className="text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Variable para diferencia Δ:
                  </label>
                  <select
                    id="comparison-diff-var-select"
                    value={effectiveSingleCode}
                    onChange={(e) => setSingleVariableCode(e.target.value)}
                    className="h-9 px-3 text-xs bg-white dark:bg-[#111822] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md cursor-pointer"
                  >
                    {selectedVars.map((v) => (
                      <option key={v.code} value={v.code}>
                        {v.code} — {v.name} ({v.unit})
                      </option>
                    ))}
                  </select>
                </div>

                <DifferenceMatrixView
                  localities={localities}
                  variableCode={effectiveSingleCode}
                  matrix={differenceMatrix}
                  isDark={isDark}
                />
              </div>
            )}

            {/* VISTA 7: Matriz de distancias bioclimáticas */}
            {activeTab === 'distances' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Métrica de distancia:
                  </span>
                  <div className="inline-flex p-0.5 bg-slate-100 dark:bg-[#111822] border border-slate-200 dark:border-slate-700 rounded-md">
                    <button
                      type="button"
                      onClick={() => onDistanceMetricChange('euclidean')}
                      className={`h-7 px-2.5 text-[11px] font-medium rounded cursor-pointer whitespace-nowrap ${
                        distanceMetric === 'euclidean'
                          ? 'bg-white dark:bg-[#1A2431] text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Euclidiana
                    </button>
                    <button
                      type="button"
                      onClick={() => onDistanceMetricChange('manhattan')}
                      className={`h-7 px-2.5 text-[11px] font-medium rounded cursor-pointer whitespace-nowrap ${
                        distanceMetric === 'manhattan'
                          ? 'bg-white dark:bg-[#1A2431] text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Manhattan
                    </button>
                  </div>
                </div>

                <DistanceMatrixView
                  localities={localities}
                  variableCodes={selectedVariableCodes}
                  matrix={distanceMatrix}
                  metric={distanceMetric}
                  methodLabel={methodLabel}
                  isDark={isDark}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
