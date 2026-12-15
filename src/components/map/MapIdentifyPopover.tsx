import { Loader2, X } from 'lucide-react';
import type { RasterIdentifyResult } from '../../types/visualization';
import { formatDecimalCoord } from '../../utils/geodesy';

interface MapIdentifyPopoverProps {
  loading: boolean;
  result: RasterIdentifyResult | null;
  onClose: () => void;
}

export function MapIdentifyPopover({ loading, result, onClose }: MapIdentifyPopoverProps) {
  if (!loading && !result) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="absolute top-14 left-1/2 -translate-x-1/2 z-[410] w-[min(92%,380px)] bg-white/96 dark:bg-[#111822]/96 border border-slate-300 dark:border-slate-700 rounded-md p-3 shadow-sm"
    >
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
          Identificación de valor ráster (resolución nativa)
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar identificación"
          className="w-6 h-6 inline-flex items-center justify-center rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {loading && (
        <div className="pt-2.5 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-700 dark:text-teal-400" />
          <span>Leyendo píxel original en el archivo GeoTIFF...</span>
        </div>
      )}

      {!loading && result && (
        <div className="pt-2.5 space-y-2 text-xs">
          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            Punto: {formatDecimalCoord(result.coords.lat, 5)}°,{' '}
            {formatDecimalCoord(result.coords.lng, 5)}°
            {result.pixel && ` · Píxel (${result.pixel.col}, ${result.pixel.row})`}
          </div>

          {result.status === 'out-of-bounds' && (
            <p className="text-slate-700 dark:text-slate-300">
              Punto fuera de la cobertura geográfica del GeoTIFF cargado.
            </p>
          )}

          {result.status === 'error' && (
            <p className="text-rose-700 dark:text-rose-400">
              {result.errorMessage || 'No fue posible identificar el valor en estas coordenadas.'}
            </p>
          )}

          {(result.status === 'ok' || result.status === 'all-nodata') && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {result.entries.map((entry) => (
                <div
                  key={entry.spec.code}
                  className="py-1.5 flex items-baseline justify-between gap-3"
                >
                  <div className="min-w-0">
                    <span className="font-mono font-semibold text-teal-800 dark:text-teal-400">
                      {entry.spec.code}
                    </span>
                    <span className="ml-1.5 text-slate-700 dark:text-slate-300">
                      {entry.spec.name}
                    </span>
                  </div>
                  <div className="font-mono tabular-nums text-right shrink-0">
                    {entry.status === 'nodata' || entry.value === null ? (
                      <span className="italic text-amber-700 dark:text-amber-400">NoData</span>
                    ) : (
                      <span className="font-semibold text-slate-900 dark:text-slate-50">
                        {entry.value.toLocaleString('es-MX', {
                          minimumFractionDigits: entry.spec.decimals,
                          maximumFractionDigits: entry.spec.decimals,
                        })}{' '}
                        <span className="font-normal text-slate-500 dark:text-slate-400">
                          {entry.spec.unit}
                        </span>
                        {entry.status === 'zero' && (
                          <span className="ml-1 text-[10px] font-sans text-teal-700 dark:text-teal-400">
                            (cero real)
                          </span>
                        )}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {result.pixel && (
            <div className="pt-1 border-t border-slate-100 dark:border-slate-800 text-[10.5px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              Centro píxel: {formatDecimalCoord(result.pixel.center.lat, 6)}°,{' '}
              {formatDecimalCoord(result.pixel.center.lng, 6)}°
            </div>
          )}
        </div>
      )}
    </div>
  );
}
