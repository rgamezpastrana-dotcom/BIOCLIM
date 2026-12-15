import { type ChangeEvent, type DragEvent, type FormEvent, useRef, useState } from 'react';
import {
  ExternalLink,
  FileUp,
  Globe,
  HardDrive,
  Loader2,
  Trash2,
} from 'lucide-react';
import {
  WORLDCLIM_BIOCLIM_DOC_URL,
  WORLDCLIM_DATA_DOC_URL,
  WORLDCLIM_MEXICO_URL,
} from '../../config/worldclim';
import type { BioclimSourceMode } from '../../hooks/useBioclimaticCharacterization';
import { formatFileSize } from '../../services/worldclimGeoTiffService';
import type {
  BioclimErrorCategory,
  RasterSourceDiagnostics,
  RemoteProbeDiagnostics,
} from '../../types/bioclima';

interface BioclimSourceControlProps {
  sourceMode: BioclimSourceMode;
  remoteUrl: string;
  sourceLoading: boolean;
  sourceError: { category: BioclimErrorCategory; message: string } | null;
  diagnostics: RasterSourceDiagnostics | null;
  remoteProbe: RemoteProbeDiagnostics | null;
  onSourceModeChange: (mode: BioclimSourceMode) => void;
  onRemoteUrlChange: (url: string) => void;
  onLoadLocalFile: (file: File) => void;
  onConnectRemoteUrl: (url: string) => void;
  onUnloadSource: () => void;
  onFocusRasterCoverage: () => void;
}

export function BioclimSourceControl({
  sourceMode,
  remoteUrl,
  sourceLoading,
  sourceError,
  diagnostics,
  remoteProbe,
  onSourceModeChange,
  onRemoteUrlChange,
  onLoadLocalFile,
  onConnectRemoteUrl,
  onUnloadSource,
  onFocusRasterCoverage,
}: BioclimSourceControlProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      onLoadLocalFile(file);
    }
    event.target.value = '';
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      onLoadLocalFile(file);
    }
  };

  const handleRemoteSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!remoteUrl.trim()) return;
    onConnectRemoteUrl(remoteUrl);
  };

  return (
    <section className="p-4 space-y-3" aria-labelledby="section-worldclim-source">
      <div className="flex items-baseline justify-between gap-2">
        <h3
          id="section-worldclim-source"
          className="text-xs font-semibold text-slate-800 dark:text-slate-200"
        >
          Caracterización bioclimática
        </h3>
        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
          WorldClim 2.1 · 30″
        </span>
      </div>

      {/* Selector de modo de fuente (Local / Remoto) */}
      <div
        role="tablist"
        aria-label="Modo de carga de datos WorldClim 2.1"
        className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-[#0B1117] border border-slate-200 dark:border-slate-800 rounded-md"
      >
        <button
          type="button"
          role="tab"
          aria-selected={sourceMode === 'local'}
          onClick={() => onSourceModeChange('local')}
          className={`h-8 px-2 inline-flex items-center justify-center gap-1.5 text-[11.5px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
            sourceMode === 'local'
              ? 'bg-white dark:bg-[#1A2431] text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <HardDrive className="w-3.5 h-3.5 shrink-0" />
          <span>Archivo local</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={sourceMode === 'remote'}
          onClick={() => onSourceModeChange('remote')}
          className={`h-8 px-2 inline-flex items-center justify-center gap-1.5 text-[11.5px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
            sourceMode === 'remote'
              ? 'bg-white dark:bg-[#1A2431] text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <Globe className="w-3.5 h-3.5 shrink-0" />
          <span>Acceso remoto</span>
        </button>
      </div>

      {/* Modo 1: Archivo GeoTIFF local */}
      {sourceMode === 'local' && (
        <div className="space-y-2.5">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`p-3 rounded-md border border-dashed transition-colors ${
              isDragging
                ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40'
                : 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0B1117]/70'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".tif,.tiff,image/tiff"
              onChange={handleFileChange}
              className="sr-only"
              aria-label="Seleccionar archivo GeoTIFF multibanda WorldClim 2.1"
            />
            <div className="space-y-2">
              <p className="text-[11.5px] text-slate-600 dark:text-slate-400 leading-snug">
                Cargue <span className="font-mono text-slate-800 dark:text-slate-200">MEX_wc2.1_30s_bio.tif</span>{' '}
                (19 bandas, 1970–2000). El archivo se lee por fragmentos directamente en su
                navegador sin subirlo a ningún servidor.
              </p>
              <button
                type="button"
                disabled={sourceLoading}
                onClick={() => fileInputRef.current?.click()}
                className="w-full h-9 px-3 inline-flex items-center justify-center gap-2 bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-60 text-white rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
              >
                {sourceLoading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    <span>Leyendo cabecera GeoTIFF...</span>
                  </>
                ) : (
                  <>
                    <FileUp className="w-3.5 h-3.5 shrink-0" />
                    <span>Seleccionar GeoTIFF (.tif)</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
            <a
              href={WORLDCLIM_MEXICO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 hover:underline"
            >
              <span>Descargar MEX_wc2.1_30s_bio.tif</span>
              <ExternalLink className="w-3 h-3 shrink-0" />
            </a>
          </div>
        </div>
      )}

      {/* Modo 2: Consulta remota por HTTP Range + verificación CORS */}
      {sourceMode === 'remote' && (
        <form onSubmit={handleRemoteSubmit} className="space-y-2.5">
          <div className="space-y-1">
            <label
              htmlFor="bioclima-remote-tif-url"
              className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
            >
              URL del archivo GeoTIFF (HTTP Range / CORS)
            </label>
            <input
              id="bioclima-remote-tif-url"
              type="url"
              value={remoteUrl}
              onChange={(e) => onRemoteUrlChange(e.target.value)}
              placeholder={WORLDCLIM_MEXICO_URL}
              className="w-full h-9 px-2.5 text-[11.5px] font-mono bg-slate-50 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={sourceLoading || !remoteUrl.trim()}
              className="flex-1 h-9 px-3 inline-flex items-center justify-center gap-1.5 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-50 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              {sourceLoading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span>Verificando CORS y Range...</span>
                </>
              ) : (
                <span>Verificar y conectar</span>
              )}
            </button>

            {remoteUrl !== WORLDCLIM_MEXICO_URL && (
              <button
                type="button"
                onClick={() => onRemoteUrlChange(WORLDCLIM_MEXICO_URL)}
                className="h-9 px-2.5 text-[11.5px] font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                UC Davis
              </button>
            )}
          </div>

          {remoteProbe && !remoteProbe.canConnectDirectly && (
            <div className="p-2.5 rounded-md bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 space-y-1.5 text-[11.5px]">
              <p className="font-medium text-amber-900 dark:text-amber-200">
                {remoteProbe.summary}
              </p>
              <p className="text-amber-800 dark:text-amber-300/90 leading-snug">
                {remoteProbe.detail}
              </p>
              <div className="pt-1 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onSourceModeChange('local')}
                  className="text-[11px] font-medium text-teal-800 dark:text-teal-300 underline cursor-pointer"
                >
                  Cambiar a Archivo local
                </button>
                <a
                  href={WORLDCLIM_MEXICO_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-800 dark:text-teal-300 hover:underline"
                >
                  <span>Descargar GeoTIFF oficial</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          )}
        </form>
      )}

      {/* Errores de formato o lectura (cuando no están cubiertos por remoteProbe) */}
      {sourceError && !(sourceMode === 'remote' && remoteProbe && !remoteProbe.canConnectDirectly) && (
        <p
          role="alert"
          className="text-[11.5px] text-rose-700 dark:text-rose-400 leading-snug"
        >
          {sourceError.message}
        </p>
      )}

      {/* Resumen de fuente activa cargada */}
      {diagnostics && (
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 space-y-2">
          <div className="space-y-0.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-medium text-slate-900 dark:text-slate-100 truncate">
                {diagnostics.sourceType === 'local'
                  ? diagnostics.sourceName
                  : 'Fuente remota conectada'}
              </span>
              <span className="text-[11px] font-mono text-teal-700 dark:text-teal-400 shrink-0">
                Activo
              </span>
            </div>
            <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {diagnostics.bandCount} bandas · {diagnostics.resolutionArcSec}″ · {diagnostics.crsCode} ·{' '}
              {formatFileSize(diagnostics.fileSizeBytes)}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onFocusRasterCoverage}
              className="flex-1 h-8 px-2.5 text-[11.5px] font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 rounded transition-colors cursor-pointer whitespace-nowrap"
            >
              Encuadrar cobertura
            </button>
            <button
              type="button"
              onClick={onUnloadSource}
              title="Descargar fuente GeoTIFF de la sesión"
              className="h-8 px-2.5 inline-flex items-center gap-1 text-[11.5px] font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 rounded transition-colors cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Quitar</span>
            </button>
          </div>
        </div>
      )}

      {/* Enlaces a documentación científica de referencia */}
      <div className="pt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
        <span>Documentación:</span>
        <a
          href={WORLDCLIM_DATA_DOC_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="text-slate-700 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-400 underline underline-offset-2"
        >
          WorldClim 2.1
        </a>
        <span aria-hidden="true">·</span>
        <a
          href={WORLDCLIM_BIOCLIM_DOC_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="text-slate-700 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-400 underline underline-offset-2"
        >
          Variables BIO1–BIO19
        </a>
      </div>
    </section>
  );
}
