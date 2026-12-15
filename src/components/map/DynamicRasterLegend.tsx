import { buildDiscreteClasses, COLOR_RAMPS, rampToCssGradient } from '../../config/colorRamps';
import type { RasterSourceDiagnostics } from '../../types/bioclima';
import type { RasterLayerStyle, RenderedRasterOverlay } from '../../types/visualization';

interface DynamicRasterLegendProps {
  diagnostics: RasterSourceDiagnostics | null;
  primaryStyle: RasterLayerStyle;
  primaryOverlay: RenderedRasterOverlay | null;
  compareEnabled: boolean;
  compareStyle: RasterLayerStyle;
  compareOverlay: RenderedRasterOverlay | null;
}

function formatLegendNumber(value: number, decimals: number): string {
  return value.toLocaleString('es-MX', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function SingleLegendBlock({
  sideLabel,
  style,
  overlay,
}: {
  sideLabel?: string;
  style: RasterLayerStyle;
  overlay: RenderedRasterOverlay;
}) {
  const { spec } = overlay;
  const rampName = COLOR_RAMPS[style.rampId].name;
  const midVal = (overlay.displayMin + overlay.displayMax) / 2;

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <div className="min-w-0">
          <span className="text-[11px] font-mono font-semibold text-teal-800 dark:text-teal-400">
            {sideLabel ? `${sideLabel} · ` : ''}
            {spec.code}
          </span>
          <span className="ml-1.5 text-[11.5px] font-medium text-slate-900 dark:text-slate-100">
            {spec.name}
          </span>
        </div>
        <span className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
          {spec.unit}
        </span>
      </div>

      {style.classification === 'continuous' ? (
        <div className="space-y-1">
          <div
            className="h-2.5 w-full rounded-xs border border-slate-300/80 dark:border-slate-700"
            style={{ background: rampToCssGradient(style.rampId) }}
          />
          <div className="flex items-center justify-between text-[10.5px] font-mono tabular-nums text-slate-700 dark:text-slate-300">
            <span>{formatLegendNumber(overlay.displayMin, spec.decimals)}</span>
            <span>{formatLegendNumber(midVal, spec.decimals)}</span>
            <span>{formatLegendNumber(overlay.displayMax, spec.decimals)}</span>
          </div>
        </div>
      ) : (
        <div className="space-y-1">
          {(() => {
            const classes = buildDiscreteClasses(
              overlay.displayMin,
              overlay.displayMax,
              style.classCount,
              style.rampId,
            );
            return (
              <>
                <div className="flex w-full h-2.5 rounded-xs overflow-hidden border border-slate-300/80 dark:border-slate-700">
                  {classes.map((cls) => (
                    <span
                      key={cls.index}
                      className="flex-1 h-full"
                      style={{ backgroundColor: cls.color }}
                      title={`${formatLegendNumber(cls.min, spec.decimals)} – ${formatLegendNumber(
                        cls.max,
                        spec.decimals,
                      )} ${spec.unit}`}
                    />
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 pt-0.5 text-[10px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                  {classes.map((cls) => (
                    <div key={cls.index} className="flex items-center gap-1.5 min-w-0">
                      <span
                        aria-hidden="true"
                        className="w-2.5 h-2.5 rounded-[2px] border border-black/15 shrink-0"
                        style={{ backgroundColor: cls.color }}
                      />
                      <span className="truncate">
                        {formatLegendNumber(cls.min, spec.decimals)}–
                        {formatLegendNumber(cls.max, spec.decimals)}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            );
          })()}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-2 text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
        <span>{rampName}</span>
        <span aria-hidden="true">·</span>
        <span>
          {overlay.isManualRange ? 'Intervalo manual' : 'Intervalo de ventana'}
        </span>
        {overlay.dataMin !== null && overlay.dataMax !== null && (
          <>
            <span aria-hidden="true">·</span>
            <span>
              Mín/Máx: {formatLegendNumber(overlay.dataMin, spec.decimals)} /{' '}
              {formatLegendNumber(overlay.dataMax, spec.decimals)}
            </span>
          </>
        )}
      </div>
    </div>
  );
}

export function DynamicRasterLegend({
  diagnostics,
  primaryStyle,
  primaryOverlay,
  compareEnabled,
  compareStyle,
  compareOverlay,
}: DynamicRasterLegendProps) {
  if (!diagnostics || !primaryStyle.visible || !primaryOverlay) {
    return null;
  }

  return (
    <aside
      aria-label="Leyenda dinámica de capas bioclimáticas"
      className="absolute bottom-9 right-2.5 z-[400] w-[268px] sm:w-[296px] max-h-[45%] overflow-y-auto bioclima-scroll bg-white/94 dark:bg-[#111822]/94 border border-slate-200 dark:border-slate-700 rounded-md p-3 space-y-2.5 backdrop-blur-[2px]"
    >
      <SingleLegendBlock
        sideLabel={compareEnabled && compareOverlay ? 'Izquierda' : undefined}
        style={primaryStyle}
        overlay={primaryOverlay}
      />

      {compareEnabled && compareOverlay && (
        <div className="pt-2.5 border-t border-slate-200 dark:border-slate-700">
          <SingleLegendBlock
            sideLabel="Derecha"
            style={compareStyle}
            overlay={compareOverlay}
          />
        </div>
      )}

      <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
        {diagnostics.datasetName} ({diagnostics.period}) · Resolución nativa{' '}
        {diagnostics.resolutionArcSec}″ (~{diagnostics.approxResolutionKm} km)
        {primaryOverlay.isDownsampled
          ? ' · Remuestreo exclusivamente visual'
          : ' · Vista a resolución nativa'}
      </div>
    </aside>
  );
}
