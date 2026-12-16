import { type ChangeEvent, type FormEvent, useRef } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FileUp,
  Globe,
  Loader2,
  RefreshCw,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  CHELSA_DATASET_DOC_URL,
  CHELSA_HOSTING_OPTIONS,
  CHELSA_OFFICIAL_BASE_URL,
  CHELSA_PAPER_DOI_URL,
  CHELSA_TECH_DOC_URL,
} from '../../config/chelsa';
import type { BioclimSourceMode } from '../../hooks/useBioclimaticCharacterization';
import { formatFileSize } from '../../services/worldclimGeoTiffService';
import type {
  BioclimErrorCategory,
  RasterSourceDiagnostics,
  RemoteProbeDiagnostics,
} from '../../types/bioclima';
import type {
  ChelsaConnectivityProbe,
  ChelsaHostingMode,
  ClimateSourceMode,
  CustomScaleProfile,
} from '../../types/chelsa';
import { BioclimSourceControl } from './BioclimSourceControl';

interface ClimateSourcePanelProps {
  climateSource: ClimateSourceMode;
  onClimateSourceChange: (mode: ClimateSourceMode) => void;
  // WorldClim 2.1 props (conservados intactos)
  wcSourceMode: BioclimSourceMode;
  wcRemoteUrl: string;
  wcSourceLoading: boolean;
  wcSourceError: { category: BioclimErrorCategory; message: string } | null;
  wcDiagnostics: RasterSourceDiagnostics | null;
  wcRemoteProbe: RemoteProbeDiagnostics | null;
  onWcSourceModeChange: (mode: BioclimSourceMode) => void;
  onWcRemoteUrlChange: (url: string) => void;
  onWcLoadLocalFile: (file: File) => void;
  onWcConnectRemoteUrl: (url: string) => void;
  onWcUnloadSource: () => void;
  onFocusRasterCoverage: () => void;
  // CHELSA 2.1 props
  chelsaHostingMode: ChelsaHostingMode;
  chelsaIsCogHosting: boolean;
  chelsaBaseUrl: string;
  chelsaMultibandUrl: string;
  chelsaMultibandScaleProfile: CustomScaleProfile;
  chelsaBio1Probe: ChelsaConnectivityProbe | null;
  chelsaProbingBio1: boolean;
  chelsaDiagnostics: RasterSourceDiagnostics | null;
  chelsaMultibandLoading: boolean;
  chelsaMultibandError: string | null;
  onChelsaHostingModeChange: (mode: ChelsaHostingMode) => void;
  onChelsaBaseUrlChange: (url: string) => void;
  onChelsaMultibandUrlChange: (url: string) => void;
  onChelsaMultibandScaleProfileChange: (profile: CustomScaleProfile) => void;
  onRunChelsaBio1Test: () => void;
  onChelsaLoadLocalMultiband: (file: File) => void;
  onChelsaConnectRemoteMultiband: (url: string) => void;
  onChelsaUnloadMultiband: () => void;
  // Archivo GeoTIFF personalizado props
  customDiagnostics: RasterSourceDiagnostics | null;
  customLoading: boolean;
  customError: string | null;
  customScaleProfile: CustomScaleProfile;
  customScale: number;
  customOffset: number;
  customRemoteUrl: string;
  customDatasetName: string;
  customPeriod: string;
  onCustomScaleProfileChange: (profile: CustomScaleProfile) => void;
  onCustomScaleChange: (scale: number) => void;
  onCustomOffsetChange: (offset: number) => void;
  onCustomRemoteUrlChange: (url: string) => void;
  onCustomDatasetNameChange: (name: string) => void;
  onCustomPeriodChange: (period: string) => void;
  onCustomLoadLocalFile: (file: File) => void;
  onCustomConnectRemoteUrl: (url: string) => void;
  onCustomUnloadSource: () => void;
}

const CLIMATE_SOURCE_OPTIONS: {
  id: ClimateSourceMode;
  label: string;
  subtitle: string;
}[] = [
  {
    id: 'worldclim',
    label: 'WorldClim 2.1',
    subtitle: '1970–2000 · GeoTIFF local o remoto',
  },
  {
    id: 'chelsa',
    label: 'CHELSA 2.1',
    subtitle: '1981–2010 · 19 COG globales (30″)',
  },
  {
    id: 'compare-sources',
    label: 'Comparación WorldClim–CHELSA',
    subtitle: 'Contraste puntual en la misma coordenada',
  },
  {
    id: 'custom',
    label: 'Archivo GeoTIFF personalizado',
    subtitle: 'Multibanda local o remoto con escala verificada',
  },
];

export function ClimateSourcePanel(props: ClimateSourcePanelProps) {
  const { climateSource, onClimateSourceChange } = props;
  const chelsaLocalInputRef = useRef<HTMLInputElement | null>(null);
  const customLocalInputRef = useRef<HTMLInputElement | null>(null);

  const handleChelsaLocalFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) props.onChelsaLoadLocalMultiband(file);
    e.target.value = '';
  };

  const handleCustomLocalFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) props.onCustomLoadLocalFile(file);
    e.target.value = '';
  };

  const handleChelsaMultibandSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!props.chelsaMultibandUrl.trim()) return;
    props.onChelsaConnectRemoteMultiband(props.chelsaMultibandUrl);
  };

  const handleCustomRemoteSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!props.customRemoteUrl.trim()) return;
    props.onCustomConnectRemoteUrl(props.customRemoteUrl);
  };

  const renderChelsaConfigSection = (compact = false) => {
    const activeHostingOption = CHELSA_HOSTING_OPTIONS.find(
      (o) => o.id === props.chelsaHostingMode,
    );

    return (
      <div className="space-y-3">
        {!compact && (
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Configuración CHELSA 2.1
            </span>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              1981–2010 · 30″
            </span>
          </div>
        )}

        {/* Selector de modalidad de alojamiento CHELSA */}
        <div className="space-y-1">
          <label
            htmlFor="bioclima-chelsa-hosting"
            className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
          >
            Alojamiento de archivos CHELSA 2.1
          </label>
          <select
            id="bioclima-chelsa-hosting"
            value={props.chelsaHostingMode}
            onChange={(e) => props.onChelsaHostingModeChange(e.target.value as ChelsaHostingMode)}
            className="w-full h-9 px-2.5 text-xs bg-slate-50 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md cursor-pointer focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
          >
            {CHELSA_HOSTING_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
          {activeHostingOption && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
              {activeHostingOption.description}
            </p>
          )}
        </div>

        {/* Modos de 19 COG remotos (Oficial, R2, B2, Institucional) */}
        {props.chelsaIsCogHosting && (
          <div className="space-y-2.5">
            <div className="space-y-1">
              <label
                htmlFor="bioclima-chelsa-base-url"
                className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
              >
                URL base de los 19 COG (CHELSA_bio1..19_1981-2010_V.2.1.tif)
              </label>
              <input
                id="bioclima-chelsa-base-url"
                type="url"
                value={props.chelsaBaseUrl}
                onChange={(e) => props.onChelsaBaseUrlChange(e.target.value)}
                placeholder={activeHostingOption?.placeholder || CHELSA_OFFICIAL_BASE_URL}
                className="w-full h-9 px-2.5 text-[11px] font-mono bg-slate-50 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={props.chelsaProbingBio1}
                onClick={props.onRunChelsaBio1Test}
                className="flex-1 h-9 px-3 inline-flex items-center justify-center gap-1.5 bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-60 text-white rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
              >
                {props.chelsaProbingBio1 ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    <span>Probando BIO1...</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                    <span>Probar conectividad BIO1</span>
                  </>
                )}
              </button>

              {props.chelsaBaseUrl !== CHELSA_OFFICIAL_BASE_URL && (
                <button
                  type="button"
                  onClick={() => props.onChelsaBaseUrlChange(CHELSA_OFFICIAL_BASE_URL)}
                  className="h-9 px-2.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 rounded-md cursor-pointer whitespace-nowrap"
                >
                  Oficial
                </button>
              )}
            </div>
          </div>
        )}

        {/* Modo GeoTIFF multibanda remoto CHELSA */}
        {props.chelsaHostingMode === 'multiband-remote' && (
          <form onSubmit={handleChelsaMultibandSubmit} className="space-y-2">
            <div className="space-y-1">
              <label
                htmlFor="bioclima-chelsa-mb-url"
                className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
              >
                URL del GeoTIFF multibanda regional (19 bandas)
              </label>
              <input
                id="bioclima-chelsa-mb-url"
                type="url"
                value={props.chelsaMultibandUrl}
                onChange={(e) => props.onChelsaMultibandUrlChange(e.target.value)}
                placeholder="https://servidor.org/CHELSA_regional_bio1-19.tif"
                className="w-full h-9 px-2.5 text-[11px] font-mono bg-slate-50 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="bioclima-chelsa-mb-scale"
                className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
              >
                Codificación de bandas (escala y desplazamiento)
              </label>
              <select
                id="bioclima-chelsa-mb-scale"
                value={props.chelsaMultibandScaleProfile}
                onChange={(e) =>
                  props.onChelsaMultibandScaleProfileChange(e.target.value as CustomScaleProfile)
                }
                className="w-full h-8 px-2 text-[11.5px] bg-slate-50 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md"
              >
                <option value="chelsa-v21">CHELSA 2.1 original (0.1 K − 273.15 / ×0.1 / BIO3 ×10)</option>
                <option value="direct">Ya convertido a °C y mm (Float32 ×1)</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={props.chelsaMultibandLoading || !props.chelsaMultibandUrl.trim()}
              className="w-full h-9 px-3 inline-flex items-center justify-center gap-1.5 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 rounded-md text-xs font-medium cursor-pointer disabled:opacity-50"
            >
              {props.chelsaMultibandLoading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Verificando bandas...</span>
                </>
              ) : (
                <>
                  <Globe className="w-3.5 h-3.5" />
                  <span>Conectar multibanda</span>
                </>
              )}
            </button>
          </form>
        )}

        {/* Modo GeoTIFF local CHELSA */}
        {props.chelsaHostingMode === 'local-multiband' && (
          <div className="space-y-2">
            <div className="space-y-1">
              <label
                htmlFor="bioclima-chelsa-local-scale"
                className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
              >
                Codificación del archivo local (orden BIO1 → BIO19)
              </label>
              <select
                id="bioclima-chelsa-local-scale"
                value={props.chelsaMultibandScaleProfile}
                onChange={(e) =>
                  props.onChelsaMultibandScaleProfileChange(e.target.value as CustomScaleProfile)
                }
                className="w-full h-8 px-2 text-[11.5px] bg-slate-50 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md"
              >
                <option value="chelsa-v21">CHELSA 2.1 original (0.1 K − 273.15 / ×0.1 / BIO3 ×10)</option>
                <option value="direct">Ya convertido a °C y mm (Float32 ×1)</option>
              </select>
            </div>

            <input
              ref={chelsaLocalInputRef}
              type="file"
              accept=".tif,.tiff,image/tiff"
              onChange={handleChelsaLocalFile}
              className="sr-only"
            />
            <button
              type="button"
              disabled={props.chelsaMultibandLoading}
              onClick={() => chelsaLocalInputRef.current?.click()}
              className="w-full h-9 px-3 inline-flex items-center justify-center gap-1.5 bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white rounded-md text-xs font-medium cursor-pointer"
            >
              {props.chelsaMultibandLoading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Verificando archivo...</span>
                </>
              ) : (
                <>
                  <FileUp className="w-3.5 h-3.5" />
                  <span>Seleccionar GeoTIFF CHELSA (.tif)</span>
                </>
              )}
            </button>
          </div>
        )}

        {props.chelsaMultibandError && (
          <p role="alert" className="text-[11.5px] text-rose-700 dark:text-rose-400 leading-snug">
            {props.chelsaMultibandError}
          </p>
        )}

        {!props.chelsaIsCogHosting && props.chelsaDiagnostics && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[11.5px]">
              <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                {props.chelsaDiagnostics.sourceName}
              </span>
              <button
                type="button"
                onClick={props.onChelsaUnloadMultiband}
                className="text-rose-700 dark:text-rose-400 hover:underline cursor-pointer shrink-0"
              >
                Quitar
              </button>
            </div>
            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              {props.chelsaDiagnostics.bandCount} bandas · {props.chelsaDiagnostics.sampleFormatLabel} ·{' '}
              {props.chelsaDiagnostics.crsCode}
            </p>
          </div>
        )}

        {/* Resultado de prueba funcional BIO1 */}
        {props.chelsaBio1Probe && (
          <div
            className={`p-2.5 rounded-md border text-[11px] space-y-1.5 ${
              props.chelsaBio1Probe.pixelExtractionOk
                ? 'bg-teal-50/70 dark:bg-teal-950/30 border-teal-200 dark:border-teal-800/80'
                : 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/70'
            }`}
          >
            <div className="flex items-start gap-1.5">
              {props.chelsaBio1Probe.pixelExtractionOk ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
              )}
              <span className="font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                {props.chelsaBio1Probe.summary}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 font-mono text-[10.5px] text-slate-700 dark:text-slate-300">
              <span>CORS: {props.chelsaBio1Probe.corsCompatible ? 'Sí' : 'Bloqueado'}</span>
              <span>
                HTTP Range: {props.chelsaBio1Probe.range206Supported ? '206 OK' : 'No'}
              </span>
              <span>
                Metadatos: {props.chelsaBio1Probe.metadataReadable ? 'Leídos' : 'Error'}
              </span>
              <span>
                Píxel BIO1:{' '}
                {props.chelsaBio1Probe.sampleCelsiusValue !== null
                  ? `${props.chelsaBio1Probe.sampleCelsiusValue.toFixed(2)} °C`
                  : 'Error'}
              </span>
            </div>

            <p className="text-slate-600 dark:text-slate-400 leading-snug">
              {props.chelsaBio1Probe.detail}
            </p>
          </div>
        )}

        {/* Referencias científicas CHELSA 2.1 */}
        {!compact && (
          <div className="pt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
            <span>CHELSA 2.1:</span>
            <a
              href={CHELSA_DATASET_DOC_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-0.5 text-slate-700 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-400 underline underline-offset-2"
            >
              <span>CHELSA-bioclim</span>
              <ExternalLink className="w-2.5 h-2.5" />
            </a>
            <span aria-hidden="true">·</span>
            <a
              href={CHELSA_TECH_DOC_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-slate-700 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-400 underline underline-offset-2"
            >
              EnviDat
            </a>
            <span aria-hidden="true">·</span>
            <a
              href={CHELSA_PAPER_DOI_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-slate-700 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-400 underline underline-offset-2"
            >
              DOI (ESSD 2022)
            </a>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="divide-y divide-slate-200 dark:divide-slate-800">
      {/* Selector maestro de fuente climática (§1) */}
      <section className="p-4 space-y-2.5" aria-labelledby="section-climate-source-selector">
        <div className="flex items-baseline justify-between gap-2">
          <h3
            id="section-climate-source-selector"
            className="text-xs font-semibold text-slate-800 dark:text-slate-200"
          >
            Fuente climática
          </h3>
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
            BIO1–BIO19
          </span>
        </div>

        <div role="radiogroup" aria-label="Selector de fuente bioclimática" className="space-y-1.5">
          {CLIMATE_SOURCE_OPTIONS.map((opt) => {
            const active = climateSource === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onClimateSourceChange(opt.id)}
                className={`w-full text-left px-3 py-2 rounded-md border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 ${
                  active
                    ? 'bg-teal-50/80 dark:bg-teal-950/40 border-teal-600/70 dark:border-teal-500/60'
                    : 'bg-transparent border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-xs font-medium ${
                      active
                        ? 'text-teal-950 dark:text-teal-100'
                        : 'text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                  {opt.subtitle}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Panel específico según fuente seleccionada */}
      {climateSource === 'worldclim' && (
        <BioclimSourceControl
          sourceMode={props.wcSourceMode}
          remoteUrl={props.wcRemoteUrl}
          sourceLoading={props.wcSourceLoading}
          sourceError={props.wcSourceError}
          diagnostics={props.wcDiagnostics}
          remoteProbe={props.wcRemoteProbe}
          onSourceModeChange={props.onWcSourceModeChange}
          onRemoteUrlChange={props.onWcRemoteUrlChange}
          onLoadLocalFile={props.onWcLoadLocalFile}
          onConnectRemoteUrl={props.onWcConnectRemoteUrl}
          onUnloadSource={props.onWcUnloadSource}
          onFocusRasterCoverage={props.onFocusRasterCoverage}
        />
      )}

      {climateSource === 'chelsa' && (
        <section className="p-4">{renderChelsaConfigSection(false)}</section>
      )}

      {climateSource === 'compare-sources' && (
        <>
          <section className="p-4 space-y-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                CHELSA 2.1 (1981–2010)
              </h4>
              <span className="text-[11px] font-mono text-teal-700 dark:text-teal-400">
                {props.chelsaIsCogHosting ? 'COG listo' : props.chelsaDiagnostics ? 'Cargado' : 'Sin archivo'}
              </span>
            </div>
            {renderChelsaConfigSection(true)}
          </section>

          <BioclimSourceControl
            sourceMode={props.wcSourceMode}
            remoteUrl={props.wcRemoteUrl}
            sourceLoading={props.wcSourceLoading}
            sourceError={props.wcSourceError}
            diagnostics={props.wcDiagnostics}
            remoteProbe={props.wcRemoteProbe}
            onSourceModeChange={props.onWcSourceModeChange}
            onRemoteUrlChange={props.onWcRemoteUrlChange}
            onLoadLocalFile={props.onWcLoadLocalFile}
            onConnectRemoteUrl={props.onWcConnectRemoteUrl}
            onUnloadSource={props.onWcUnloadSource}
            onFocusRasterCoverage={props.onFocusRasterCoverage}
          />
        </>
      )}

      {climateSource === 'custom' && (
        <section className="p-4 space-y-3" aria-labelledby="section-custom-geotiff">
          <div className="flex items-baseline justify-between gap-2">
            <h4
              id="section-custom-geotiff"
              className="text-xs font-semibold text-slate-800 dark:text-slate-200"
            >
              Archivo GeoTIFF personalizado
            </h4>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              19 bandas
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label
                htmlFor="custom-ds-name"
                className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
              >
                Nombre de fuente
              </label>
              <input
                id="custom-ds-name"
                type="text"
                value={props.customDatasetName}
                onChange={(e) => props.onCustomDatasetNameChange(e.target.value)}
                className="w-full h-8 px-2 text-xs bg-slate-50 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="custom-ds-period"
                className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
              >
                Periodo climático
              </label>
              <input
                id="custom-ds-period"
                type="text"
                value={props.customPeriod}
                onChange={(e) => props.onCustomPeriodChange(e.target.value)}
                className="w-full h-8 px-2 text-xs bg-slate-50 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="custom-scale-profile"
              className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
            >
              Perfil de escala y desplazamiento (orden BIO1 → BIO19)
            </label>
            <select
              id="custom-scale-profile"
              value={props.customScaleProfile}
              onChange={(e) =>
                props.onCustomScaleProfileChange(e.target.value as CustomScaleProfile)
              }
              className="w-full h-8 px-2 text-[11.5px] bg-slate-50 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded"
            >
              <option value="direct">Directo ×1 (Float32 en °C y mm)</option>
              <option value="chelsa-v21">Catálogo CHELSA 2.1 (escala y offset por banda)</option>
              <option value="custom-linear">Escala y desplazamiento manuales (x · a + b)</option>
            </select>
          </div>

          {props.customScaleProfile === 'custom-linear' && (
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label
                  htmlFor="custom-scale-val"
                  className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                >
                  Escala (a)
                </label>
                <input
                  id="custom-scale-val"
                  type="number"
                  step="any"
                  value={props.customScale}
                  onChange={(e) => props.onCustomScaleChange(Number(e.target.value) || 1)}
                  className="w-full h-8 px-2 text-xs font-mono bg-slate-50 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="custom-offset-val"
                  className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                >
                  Desplazamiento (b)
                </label>
                <input
                  id="custom-offset-val"
                  type="number"
                  step="any"
                  value={props.customOffset}
                  onChange={(e) => props.onCustomOffsetChange(Number(e.target.value) || 0)}
                  className="w-full h-8 px-2 text-xs font-mono bg-slate-50 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded"
                />
              </div>
            </div>
          )}

          <input
            ref={customLocalInputRef}
            type="file"
            accept=".tif,.tiff,image/tiff"
            onChange={handleCustomLocalFile}
            className="sr-only"
          />
          <button
            type="button"
            disabled={props.customLoading}
            onClick={() => customLocalInputRef.current?.click()}
            className="w-full h-9 px-3 inline-flex items-center justify-center gap-1.5 bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white rounded-md text-xs font-medium cursor-pointer"
          >
            {props.customLoading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Leyendo GeoTIFF...</span>
              </>
            ) : (
              <>
                <FileUp className="w-3.5 h-3.5" />
                <span>Cargar GeoTIFF local (.tif)</span>
              </>
            )}
          </button>

          <form onSubmit={handleCustomRemoteSubmit} className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <label
              htmlFor="custom-remote-url"
              className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
            >
              O conectar COG remoto (CORS + HTTP Range)
            </label>
            <div className="flex items-center gap-1.5">
              <input
                id="custom-remote-url"
                type="url"
                value={props.customRemoteUrl}
                onChange={(e) => props.onCustomRemoteUrlChange(e.target.value)}
                placeholder="https://servidor.org/bioclim_19bandas.tif"
                className="flex-1 min-w-0 h-8 px-2 text-[11px] font-mono bg-slate-50 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded"
              />
              <button
                type="submit"
                disabled={props.customLoading || !props.customRemoteUrl.trim()}
                className="h-8 px-2.5 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 rounded text-[11px] font-medium cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                Conectar
              </button>
            </div>
          </form>

          {props.customError && (
            <p role="alert" className="text-[11.5px] text-rose-700 dark:text-rose-400 leading-snug">
              {props.customError}
            </p>
          )}

          {props.customDiagnostics && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[11.5px]">
                <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                  {props.customDiagnostics.sourceName}
                </span>
                <button
                  type="button"
                  onClick={props.onCustomUnloadSource}
                  className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-400 hover:underline cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Quitar</span>
                </button>
              </div>
              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                {props.customDiagnostics.bandCount} bandas · {props.customDiagnostics.sampleFormatLabel} ·{' '}
                {formatFileSize(props.customDiagnostics.fileSizeBytes)}
              </p>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
