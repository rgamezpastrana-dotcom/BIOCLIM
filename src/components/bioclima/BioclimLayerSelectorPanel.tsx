import { type FormEvent, useEffect, useState } from 'react';
import { Eye, EyeOff, Loader2, RotateCcw, SplitSquareHorizontal } from 'lucide-react';
import { COLOR_RAMP_LIST, rampToCssGradient } from '../../config/colorRamps';
import {
  BIOCLIM_VARIABLES,
  PLUVIOMETRIC_VARIABLES,
  THERMAL_VARIABLES,
} from '../../config/worldclim';
import type { RasterSourceDiagnostics } from '../../types/bioclima';
import type {
  ClassificationMode,
  ColorRampId,
  RasterLayerStyle,
  RenderedRasterOverlay,
} from '../../types/visualization';

interface BioclimLayerSelectorPanelProps {
  diagnostics: RasterSourceDiagnostics | null;
  primaryStyle: RasterLayerStyle;
  primaryOverlay: RenderedRasterOverlay | null;
  compareEnabled: boolean;
  compareStyle: RasterLayerStyle;
  compareOverlay: RenderedRasterOverlay | null;
  isRendering: boolean;
  renderError: string | null;
  onSelectPrimaryBand: (bandIndex: number) => void;
  onTogglePrimaryVisibility: () => void;
  onSetPrimaryOpacity: (opacity: number) => void;
  onSetPrimaryRamp: (rampId: ColorRampId) => void;
  onSetPrimaryClassification: (mode: ClassificationMode) => void;
  onSetPrimaryClassCount: (count: number) => void;
  onSetPrimaryManualRange: (min: number | null, max: number | null) => void;
  onToggleCompareEnabled: () => void;
  onSelectCompareBand: (bandIndex: number) => void;
  onSetCompareOpacity: (opacity: number) => void;
  onSetCompareRamp: (rampId: ColorRampId) => void;
  onSetCompareClassification: (mode: ClassificationMode) => void;
  onSetCompareClassCount: (count: number) => void;
  onSetCompareManualRange: (min: number | null, max: number | null) => void;
}

function LayerStyleControls({
  idPrefix,
  style,
  overlay,
  onSetOpacity,
  onSetRamp,
  onSetClassification,
  onSetClassCount,
  onSetManualRange,
}: {
  idPrefix: string;
  style: RasterLayerStyle;
  overlay: RenderedRasterOverlay | null;
  onSetOpacity: (opacity: number) => void;
  onSetRamp: (rampId: ColorRampId) => void;
  onSetClassification: (mode: ClassificationMode) => void;
  onSetClassCount: (count: number) => void;
  onSetManualRange: (min: number | null, max: number | null) => void;
}) {
  const spec = BIOCLIM_VARIABLES[style.bandIndex];
  const [minText, setMinText] = useState('');
  const [maxText, setMaxText] = useState('');
  const [rangeError, setRangeError] = useState<string | null>(null);

  useEffect(() => {
    if (style.manualMin !== null && style.manualMax !== null) {
      setMinText(String(style.manualMin));
      setMaxText(String(style.manualMax));
    } else if (overlay && overlay.dataMin !== null && overlay.dataMax !== null) {
      setMinText(overlay.dataMin.toFixed(spec.decimals));
      setMaxText(overlay.dataMax.toFixed(spec.decimals));
    } else {
      setMinText('');
      setMaxText('');
    }
    setRangeError(null);
  }, [style.bandIndex, style.manualMin, style.manualMax, overlay?.dataMin, overlay?.dataMax, spec.decimals]);

  const handleApplyRange = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const minVal = Number(minText.trim().replace(',', '.'));
    const maxVal = Number(maxText.trim().replace(',', '.'));
    if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) {
      setRangeError('Ingrese valores numéricos válidos para mínimo y máximo.');
      return;
    }
    if (maxVal <= minVal) {
      setRangeError('El valor máximo debe ser mayor que el mínimo.');
      return;
    }
    setRangeError(null);
    onSetManualRange(minVal, maxVal);
  };

  return (
    <div className="space-y-3">
      {/* Control de opacidad */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[11px]">
          <label htmlFor={`${idPrefix}-opacity`} className="text-slate-600 dark:text-slate-400">
            Opacidad
          </label>
          <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
            {Math.round(style.opacity * 100)}%
          </span>
        </div>
        <input
          id={`${idPrefix}-opacity`}
          type="range"
          min={0}
          max={100}
          step={2}
          value={Math.round(style.opacity * 100)}
          onChange={(e) => onSetOpacity(Number(e.target.value) / 100)}
          className="w-full h-1.5 accent-teal-700 dark:accent-teal-500 cursor-pointer"
        />
      </div>

      {/* Selector de rampa cromática */}
      <div className="space-y-1.5">
        <label
          htmlFor={`${idPrefix}-ramp`}
          className="block text-[11px] text-slate-600 dark:text-slate-400"
        >
          Rampa cromática
        </label>
        <select
          id={`${idPrefix}-ramp`}
          value={style.rampId}
          onChange={(e) => onSetRamp(e.target.value as ColorRampId)}
          className="w-full h-9 px-2.5 text-xs bg-slate-50 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 cursor-pointer"
        >
          {COLOR_RAMP_LIST.map((ramp) => (
            <option key={ramp.id} value={ramp.id}>
              {ramp.name}
            </option>
          ))}
        </select>
        <div
          aria-hidden="true"
          className="h-2 w-full rounded-sm border border-slate-300/70 dark:border-slate-700"
          style={{ background: rampToCssGradient(style.rampId) }}
        />
      </div>

      {/* Clasificación continua vs discreta */}
      <div className="space-y-1.5">
        <span className="block text-[11px] text-slate-600 dark:text-slate-400">
          Clasificación
        </span>
        <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-100 dark:bg-[#0B1117] border border-slate-200 dark:border-slate-800 rounded-md">
          <button
            type="button"
            onClick={() => onSetClassification('continuous')}
            className={`h-7 text-[11px] font-medium rounded transition-colors cursor-pointer ${
              style.classification === 'continuous'
                ? 'bg-white dark:bg-[#1A2431] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Continua
          </button>
          <button
            type="button"
            onClick={() => onSetClassification('discrete')}
            className={`h-7 text-[11px] font-medium rounded transition-colors cursor-pointer ${
              style.classification === 'discrete'
                ? 'bg-white dark:bg-[#1A2431] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Discreta
          </button>
        </div>

        {style.classification === 'discrete' && (
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">Intervalos</span>
            <div className="flex items-center gap-1">
              {[5, 7, 9].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => onSetClassCount(n)}
                  className={`h-7 px-2 text-[11px] font-mono tabular-nums rounded border transition-colors cursor-pointer ${
                    style.classCount === n
                      ? 'bg-teal-50 dark:bg-teal-950/60 border-teal-600/60 text-teal-900 dark:text-teal-200 font-semibold'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Valores mínimo/máximo y ajuste manual del intervalo */}
      <form onSubmit={handleApplyRange} className="space-y-2" noValidate>
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[11px] text-slate-600 dark:text-slate-400">
            Intervalo ({spec.unit})
          </span>
          {overlay && overlay.dataMin !== null && overlay.dataMax !== null && (
            <span className="text-[10.5px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              Datos: {overlay.dataMin.toFixed(spec.decimals)} a{' '}
              {overlay.dataMax.toFixed(spec.decimals)}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor={`${idPrefix}-min`} className="sr-only">
              Valor mínimo de representación
            </label>
            <input
              id={`${idPrefix}-min`}
              type="text"
              inputMode="decimal"
              value={minText}
              onChange={(e) => setMinText(e.target.value)}
              placeholder="Mín."
              className="w-full h-8 px-2 text-[11.5px] font-mono tabular-nums bg-slate-50 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
            />
          </div>
          <div>
            <label htmlFor={`${idPrefix}-max`} className="sr-only">
              Valor máximo de representación
            </label>
            <input
              id={`${idPrefix}-max`}
              type="text"
              inputMode="decimal"
              value={maxText}
              onChange={(e) => setMaxText(e.target.value)}
              placeholder="Máx."
              className="w-full h-8 px-2 text-[11.5px] font-mono tabular-nums bg-slate-50 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
            />
          </div>
        </div>

        {rangeError && (
          <p role="alert" className="text-[11px] text-rose-700 dark:text-rose-400">
            {rangeError}
          </p>
        )}

        <div className="flex items-center gap-1.5">
          <button
            type="submit"
            className="flex-1 h-8 px-2.5 text-[11px] font-medium text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 rounded transition-colors cursor-pointer whitespace-nowrap"
          >
            Aplicar intervalo
          </button>
          <button
            type="button"
            onClick={() => onSetManualRange(null, null)}
            disabled={style.manualMin === null && style.manualMax === null}
            title="Restablecer intervalo automático de los datos"
            className="h-8 px-2 inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 disabled:opacity-40 rounded transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Auto</span>
          </button>
        </div>
      </form>
    </div>
  );
}

export function BioclimLayerSelectorPanel({
  diagnostics,
  primaryStyle,
  primaryOverlay,
  compareEnabled,
  compareStyle,
  compareOverlay,
  isRendering,
  renderError,
  onSelectPrimaryBand,
  onTogglePrimaryVisibility,
  onSetPrimaryOpacity,
  onSetPrimaryRamp,
  onSetPrimaryClassification,
  onSetPrimaryClassCount,
  onSetPrimaryManualRange,
  onToggleCompareEnabled,
  onSelectCompareBand,
  onSetCompareOpacity,
  onSetCompareRamp,
  onSetCompareClassification,
  onSetCompareClassCount,
  onSetCompareManualRange,
}: BioclimLayerSelectorPanelProps) {
  const [activeGroupTab, setActiveGroupTab] = useState<'thermal' | 'pluviometric'>('thermal');
  const [compareGroupTab, setCompareGroupTab] = useState<'thermal' | 'pluviometric'>('pluviometric');

  const activeSpec = BIOCLIM_VARIABLES[primaryStyle.bandIndex];
  const compareSpec = BIOCLIM_VARIABLES[compareStyle.bandIndex];
  const visibleGroupVars =
    activeGroupTab === 'thermal' ? THERMAL_VARIABLES : PLUVIOMETRIC_VARIABLES;
  const compareGroupVars =
    compareGroupTab === 'thermal' ? THERMAL_VARIABLES : PLUVIOMETRIC_VARIABLES;

  return (
    <section className="p-4 space-y-3" aria-labelledby="section-bioclim-layers">
      <div className="flex items-center justify-between gap-2">
        <h3
          id="section-bioclim-layers"
          className="text-xs font-semibold text-slate-800 dark:text-slate-200"
        >
          Capas bioclimáticas (BIO1–BIO19)
        </h3>
        {diagnostics && (
          <button
            type="button"
            onClick={onTogglePrimaryVisibility}
            aria-pressed={primaryStyle.visible}
            title={primaryStyle.visible ? 'Ocultar capa bioclimática' : 'Mostrar capa bioclimática'}
            className="h-7 px-2 inline-flex items-center gap-1 text-[11px] font-medium text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 dark:hover:bg-teal-900/60 border border-teal-200 dark:border-teal-800 rounded transition-colors cursor-pointer whitespace-nowrap"
          >
            {primaryStyle.visible ? (
              <>
                <Eye className="w-3.5 h-3.5" />
                <span>Visible</span>
              </>
            ) : (
              <>
                <EyeOff className="w-3.5 h-3.5" />
                <span>Oculta</span>
              </>
            )}
          </button>
        )}
      </div>

      {!diagnostics ? (
        <p className="text-[11.5px] text-slate-500 dark:text-slate-400 leading-relaxed">
          Cargue el archivo GeoTIFF de WorldClim 2.1 arriba para activar la visualización
          cartográfica individual de las 19 variables (BIO1–BIO19) y la comparación con deslizador.
        </p>
      ) : (
        <div className="space-y-3.5">
          {/* Selector de grupo: Térmicas (BIO1-BIO11) vs Pluviométricas (BIO12-BIO19) */}
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-100 dark:bg-[#0B1117] border border-slate-200 dark:border-slate-800 rounded-md">
              <button
                type="button"
                onClick={() => setActiveGroupTab('thermal')}
                className={`h-7 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  activeGroupTab === 'thermal'
                    ? 'bg-white dark:bg-[#1A2431] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Térmicas (BIO1–11)
              </button>
              <button
                type="button"
                onClick={() => setActiveGroupTab('pluviometric')}
                className={`h-7 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  activeGroupTab === 'pluviometric'
                    ? 'bg-white dark:bg-[#1A2431] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Pluviales (BIO12–19)
              </button>
            </div>

            <div className="max-h-44 overflow-y-auto bioclima-scroll border border-slate-200 dark:border-slate-800 rounded-md divide-y divide-slate-100 dark:divide-slate-800/80">
              {visibleGroupVars.map((variable) => {
                const isSelected = primaryStyle.bandIndex === variable.index;
                const isUnavailable = variable.index >= diagnostics.bandCount;
                return (
                  <button
                    key={variable.code}
                    type="button"
                    disabled={isUnavailable}
                    onClick={() => onSelectPrimaryBand(variable.index)}
                    className={`w-full text-left px-2.5 py-2 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      isSelected
                        ? 'bg-teal-50/90 dark:bg-teal-950/50'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span
                        className={`text-[11.5px] font-mono font-semibold ${
                          isSelected
                            ? 'text-teal-800 dark:text-teal-300'
                            : 'text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {variable.code}
                      </span>
                      <span className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400">
                        {variable.unit}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-snug mt-0.5">
                      {variable.name}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Ficha de la capa activa */}
          <div className="p-2.5 rounded-md bg-slate-50 dark:bg-[#0B1117] border border-slate-200 dark:border-slate-800 space-y-1">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {activeSpec.code} · {activeSpec.name}
              </span>
              {isRendering && (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-700 dark:text-teal-400 shrink-0" />
              )}
            </div>
            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              Unidad: {activeSpec.unit} · {diagnostics.datasetName} ({diagnostics.period}) ·{' '}
              {diagnostics.resolutionArcSec}″ (~{diagnostics.approxResolutionKm} km)
            </p>
          </div>

          {renderError && (
            <p role="alert" className="text-[11.5px] text-rose-700 dark:text-rose-400">
              {renderError}
            </p>
          )}

          {/* Controles de representación de la capa principal */}
          {primaryStyle.visible && (
            <LayerStyleControls
              idPrefix="primary-layer"
              style={primaryStyle}
              overlay={primaryOverlay}
              onSetOpacity={onSetPrimaryOpacity}
              onSetRamp={onSetPrimaryRamp}
              onSetClassification={onSetPrimaryClassification}
              onSetClassCount={onSetPrimaryClassCount}
              onSetManualRange={onSetPrimaryManualRange}
            />
          )}

          {/* Comparación de dos variables con deslizador cartográfico */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <button
              type="button"
              onClick={onToggleCompareEnabled}
              aria-pressed={compareEnabled}
              className={`w-full h-9 px-3 inline-flex items-center justify-center gap-2 rounded-md border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                compareEnabled
                  ? 'bg-teal-700 dark:bg-teal-600 text-white border-teal-700 dark:border-teal-600'
                  : 'bg-slate-50 dark:bg-[#0B1117] text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <SplitSquareHorizontal className="w-4 h-4 shrink-0" />
              <span>
                {compareEnabled ? 'Desactivar comparación' : 'Comparar dos variables'}
              </span>
            </button>

            {compareEnabled && (
              <div className="space-y-3 pt-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[11.5px] font-semibold text-slate-800 dark:text-slate-200">
                    Capa derecha (comparación)
                  </span>
                  <span className="text-[11px] font-mono text-teal-700 dark:text-teal-400">
                    {compareSpec.code} · {compareSpec.unit}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-100 dark:bg-[#0B1117] border border-slate-200 dark:border-slate-800 rounded-md">
                  <button
                    type="button"
                    onClick={() => setCompareGroupTab('thermal')}
                    className={`h-7 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                      compareGroupTab === 'thermal'
                        ? 'bg-white dark:bg-[#1A2431] text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Térmicas
                  </button>
                  <button
                    type="button"
                    onClick={() => setCompareGroupTab('pluviometric')}
                    className={`h-7 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                      compareGroupTab === 'pluviometric'
                        ? 'bg-white dark:bg-[#1A2431] text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Pluviales
                  </button>
                </div>

                <select
                  aria-label="Seleccionar segunda variable bioclimática para comparación"
                  value={compareStyle.bandIndex}
                  onChange={(e) => onSelectCompareBand(Number(e.target.value))}
                  className="w-full h-9 px-2.5 text-xs bg-slate-50 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 cursor-pointer"
                >
                  {compareGroupVars.map((variable) => (
                    <option
                      key={variable.code}
                      value={variable.index}
                      disabled={variable.index >= diagnostics.bandCount}
                    >
                      {variable.code} — {variable.name} ({variable.unit})
                    </option>
                  ))}
                </select>

                <LayerStyleControls
                  idPrefix="compare-layer"
                  style={compareStyle}
                  overlay={compareOverlay}
                  onSetOpacity={onSetCompareOpacity}
                  onSetRamp={onSetCompareRamp}
                  onSetClassification={onSetCompareClassification}
                  onSetClassCount={onSetCompareClassCount}
                  onSetManualRange={onSetCompareManualRange}
                />
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
