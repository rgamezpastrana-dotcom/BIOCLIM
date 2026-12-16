import { useState } from 'react';
import { ChevronDown, ChevronUp, ExternalLink } from 'lucide-react';
import {
  CHELSA_DATASET_DOC_URL,
  CHELSA_PAPER_DOI_URL,
  CHELSA_TECH_DOC_URL,
} from '../../config/chelsa';
import {
  WORLDCLIM_BIOCLIM_DOC_URL,
  WORLDCLIM_DATA_DOC_URL,
} from '../../config/worldclim';
import { formatFileSize } from '../../services/worldclimGeoTiffService';
import type {
  RasterSourceDiagnostics,
  RemoteProbeDiagnostics,
  RemoteProtocolStatus,
} from '../../types/bioclima';
import type { ChelsaConnectivityProbe } from '../../types/chelsa';

interface SourceDiagnosticsPanelProps {
  diagnostics: RasterSourceDiagnostics | null;
  remoteProbe: RemoteProbeDiagnostics | null;
  chelsaBio1Probe?: ChelsaConnectivityProbe | null;
}

const PROTOCOL_LABELS: Record<RemoteProtocolStatus, string> = {
  'not-applicable': 'No aplica (archivo local)',
  supported: 'Compatible',
  unsupported: 'No compatible',
  blocked: 'Bloqueado por CORS del origen',
  unknown: 'No verificado',
};

export function SourceDiagnosticsPanel({
  diagnostics,
  remoteProbe,
  chelsaBio1Probe,
}: SourceDiagnosticsPanelProps) {
  const [expanded, setExpanded] = useState(true);

  if (!diagnostics && !remoteProbe && !chelsaBio1Probe) {
    return null;
  }

  return (
    <section className="p-4 space-y-3" aria-labelledby="results-source-diagnostics">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="w-full flex items-center justify-between gap-2 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-teal-600 rounded"
      >
        <h3
          id="results-source-diagnostics"
          className="text-xs font-semibold text-slate-800 dark:text-slate-200"
        >
          Diagnóstico de la fuente de información
        </h3>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
        )}
      </button>

      {expanded && (
        <div className="space-y-3 text-xs">
          {diagnostics && (
            <>
              <dl className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-slate-500 dark:text-slate-400 shrink-0">Conjunto / Periodo</dt>
                  <dd className="text-right text-slate-800 dark:text-slate-200 font-medium">
                    {diagnostics.datasetName} · {diagnostics.period}
                  </dd>
                </div>

                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-slate-500 dark:text-slate-400 shrink-0">Modo de lectura</dt>
                  <dd className="text-right text-slate-800 dark:text-slate-200">
                    {diagnostics.sourceType === 'local'
                      ? 'GeoTIFF local (navegador)'
                      : 'Remoto optimizado (HTTP Range)'}
                  </dd>
                </div>

                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-slate-500 dark:text-slate-400 shrink-0">Origen</dt>
                  <dd
                    title={diagnostics.sourceName}
                    className="font-mono text-[11px] text-right text-slate-700 dark:text-slate-300 truncate max-w-[210px]"
                  >
                    {diagnostics.sourceName}
                  </dd>
                </div>

                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-slate-500 dark:text-slate-400 shrink-0">Tamaño</dt>
                  <dd className="font-mono tabular-nums text-[11.5px] text-right text-slate-700 dark:text-slate-300">
                    {formatFileSize(diagnostics.fileSizeBytes)}
                  </dd>
                </div>

                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-slate-500 dark:text-slate-400 shrink-0">Sistema de referencia</dt>
                  <dd
                    className={`font-mono text-[11.5px] text-right ${
                      diagnostics.isWgs84
                        ? 'text-teal-700 dark:text-teal-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {diagnostics.crsCode} · {diagnostics.crsName}
                  </dd>
                </div>

                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-slate-500 dark:text-slate-400 shrink-0">Resolución espacial</dt>
                  <dd className="font-mono tabular-nums text-[11.5px] text-right text-slate-700 dark:text-slate-300">
                    {diagnostics.resolutionArcSec}″ (~{diagnostics.approxResolutionKm} km)
                  </dd>
                </div>

                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-slate-500 dark:text-slate-400 shrink-0">Dimensiones</dt>
                  <dd className="font-mono tabular-nums text-[11.5px] text-right text-slate-700 dark:text-slate-300">
                    {diagnostics.width.toLocaleString('es-MX')} ×{' '}
                    {diagnostics.height.toLocaleString('es-MX')} px
                  </dd>
                </div>

                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-slate-500 dark:text-slate-400 shrink-0">Estructura interna</dt>
                  <dd className="font-mono text-[11.5px] text-right text-slate-700 dark:text-slate-300">
                    {diagnostics.storageLayout}
                  </dd>
                </div>

                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-slate-500 dark:text-slate-400 shrink-0">Cobertura geográfica</dt>
                  <dd className="font-mono tabular-nums text-[11px] text-right text-slate-700 dark:text-slate-300">
                    <div>
                      Lon {diagnostics.bbox[0].toFixed(2)}° a {diagnostics.bbox[2].toFixed(2)}°
                    </div>
                    <div>
                      Lat {diagnostics.bbox[1].toFixed(2)}° a {diagnostics.bbox[3].toFixed(2)}°
                    </div>
                  </dd>
                </div>

                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-slate-500 dark:text-slate-400 shrink-0">Bandas y orden</dt>
                  <dd className="text-right text-[11.5px] text-slate-700 dark:text-slate-300">
                    {diagnostics.bandCount} bandas · {diagnostics.bandOrderNote}
                  </dd>
                </div>

                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-slate-500 dark:text-slate-400 shrink-0">Tipo de dato</dt>
                  <dd className="font-mono text-[11px] text-right text-slate-700 dark:text-slate-300">
                    {diagnostics.sampleFormatLabel}
                  </dd>
                </div>

                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-slate-500 dark:text-slate-400 shrink-0">Factor de escala</dt>
                  <dd className="text-right text-[11px] text-slate-700 dark:text-slate-300 leading-snug max-w-[220px]">
                    {diagnostics.scaleInfo.note}
                  </dd>
                </div>

                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-slate-500 dark:text-slate-400 shrink-0">Valor NoData</dt>
                  <dd className="font-mono text-[11px] text-right text-slate-700 dark:text-slate-300 max-w-[220px]">
                    {diagnostics.noDataDescriptor}
                  </dd>
                </div>
              </dl>

              {diagnostics.warnings.length > 0 && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 space-y-1.5">
                  <span className="block text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                    Observaciones de verificación
                  </span>
                  {diagnostics.warnings.map((warning) => (
                    <p
                      key={warning.code}
                      className="text-[11px] text-amber-800 dark:text-amber-300/90 leading-snug"
                    >
                      {warning.message}
                    </p>
                  ))}
                </div>
              )}
            </>
          )}

          {/* Registro de verificación remota CORS / HTTP Range */}
          {remoteProbe && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 space-y-1.5">
              <span className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                Verificación de acceso remoto
              </span>
              <dl className="space-y-1 text-[11.5px]">
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-slate-500 dark:text-slate-400">CORS en navegador</dt>
                  <dd
                    className={`font-medium text-right ${
                      remoteProbe.corsStatus === 'supported'
                        ? 'text-teal-700 dark:text-teal-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {PROTOCOL_LABELS[remoteProbe.corsStatus]}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-slate-500 dark:text-slate-400">HTTP Range</dt>
                  <dd className="font-mono text-right text-slate-700 dark:text-slate-300">
                    {PROTOCOL_LABELS[remoteProbe.rangeStatus]}
                    {remoteProbe.httpStatus ? ` (${remoteProbe.httpStatus})` : ''}
                  </dd>
                </div>
              </dl>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                {remoteProbe.detail}
              </p>
            </div>
          )}

          {/* Registro de verificación CHELSA 2.1 BIO1 */}
          {chelsaBio1Probe && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 space-y-1.5">
              <span className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                Verificación CHELSA 2.1 (BIO1)
              </span>
              <dl className="space-y-1 text-[11.5px]">
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-slate-500 dark:text-slate-400">CORS / HTTP 206</dt>
                  <dd
                    className={`font-mono text-right ${
                      chelsaBio1Probe.corsCompatible && chelsaBio1Probe.range206Supported
                        ? 'text-teal-700 dark:text-teal-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {chelsaBio1Probe.corsCompatible ? 'CORS OK' : 'CORS bloqueado'} ·{' '}
                    {chelsaBio1Probe.range206Supported ? '206 OK' : 'Sin 206'}
                  </dd>
                </div>
                {chelsaBio1Probe.sampleCelsiusValue !== null && (
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-slate-500 dark:text-slate-400">
                      Píxel prueba ({chelsaBio1Probe.sampleLocationName})
                    </dt>
                    <dd className="font-mono tabular-nums text-right text-slate-800 dark:text-slate-200">
                      {chelsaBio1Probe.sampleCelsiusValue.toFixed(2)} °C (crudo{' '}
                      {chelsaBio1Probe.sampleRawValue})
                    </dd>
                  </div>
                )}
              </dl>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                {chelsaBio1Probe.detail}
              </p>
            </div>
          )}

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
            <a
              href={WORLDCLIM_DATA_DOC_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 hover:underline"
            >
              <span>WorldClim 2.1</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href={WORLDCLIM_BIOCLIM_DOC_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 hover:underline"
            >
              <span>BIO1–BIO19</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href={CHELSA_DATASET_DOC_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 hover:underline"
            >
              <span>CHELSA-bioclim</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href={CHELSA_TECH_DOC_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 hover:underline"
            >
              <span>EnviDat</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href={CHELSA_PAPER_DOI_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 hover:underline"
            >
              <span>DOI 10.5194/essd-14-5573-2022</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      )}
    </section>
  );
}
