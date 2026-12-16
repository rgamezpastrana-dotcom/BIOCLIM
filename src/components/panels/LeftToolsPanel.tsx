import { type FormEvent, useEffect, useRef, useState } from 'react';
import {
  Check,
  Crosshair,
  Loader2,
  MapPin,
  PanelLeftClose,
  Pentagon,
  Pipette,
  RotateCcw,
  Ruler,
  Search,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { BASEMAP_LIST } from '../../config/basemaps';
import type { BioclimSourceMode } from '../../hooks/useBioclimaticCharacterization';
import { searchLocalities } from '../../services/geocodingService';
import type {
  BioclimErrorCategory,
  BioclimPointResult,
  PixelGeometry,
  RasterSourceDiagnostics,
  RemoteProbeDiagnostics,
} from '../../types/bioclima';
import type {
  ChelsaConnectivityProbe,
  ChelsaHostingMode,
  ClimateSourceMode,
  CustomScaleProfile,
} from '../../types/chelsa';
import type { BioclimLocalityRecord, LocalityCollection } from '../../types/comparison';
import type {
  BasemapId,
  Coordinates,
  GeocodingResult,
  LayerVisibilityState,
  MapToolMode,
  MeasurementState,
  SelectedLocation,
} from '../../types/geo';
import type {
  ClassificationMode,
  ColorRampId,
  RasterLayerStyle,
  RenderedRasterOverlay,
} from '../../types/visualization';
import { formatDecimalCoord, validateManualCoordinates } from '../../utils/geodesy';
import { BioclimLayerSelectorPanel } from '../bioclima/BioclimLayerSelectorPanel';
import { ClimateSourcePanel } from '../bioclima/ClimateSourcePanel';
import { LocalityCollectionPanel } from '../comparison/LocalityCollectionPanel';

interface LeftToolsPanelProps {
  isOpen: boolean;
  basemap: BasemapId;
  toolMode: MapToolMode;
  selectedLocation: SelectedLocation | null;
  measurement: MeasurementState;
  layers: LayerVisibilityState;
  onClose: () => void;
  onBasemapChange: (basemap: BasemapId) => void;
  onToolModeChange: (mode: MapToolMode) => void;
  onManualCoordinateSubmit: (coords: Coordinates) => void;
  onSelectSearchResult: (result: GeocodingResult) => void;
  onResetMexico: () => void;
  onToggleLayer: (layer: keyof LayerVisibilityState) => void;
  onUndoMeasurementVertex: () => void;
  onFinishMeasurement: () => void;
  onClearMeasurement: () => void;
  // Selector de fuente climática y fuentes WorldClim / CHELSA / Personalizado
  climateSource: ClimateSourceMode;
  onClimateSourceChange: (mode: ClimateSourceMode) => void;
  bioclimSourceMode: BioclimSourceMode;
  bioclimRemoteUrl: string;
  bioclimSourceLoading: boolean;
  bioclimSourceError: { category: BioclimErrorCategory; message: string } | null;
  bioclimDiagnostics: RasterSourceDiagnostics | null;
  activeDiagnostics: RasterSourceDiagnostics | null;
  layerDiagnostics: RasterSourceDiagnostics | null;
  bioclimRemoteProbe: RemoteProbeDiagnostics | null;
  bioclimPixel: PixelGeometry | null;
  onBioclimSourceModeChange: (mode: BioclimSourceMode) => void;
  onBioclimRemoteUrlChange: (url: string) => void;
  onLoadLocalGeoTiff: (file: File) => void;
  onConnectRemoteGeoTiff: (url: string) => void;
  onUnloadGeoTiff: () => void;
  onFocusRasterCoverage: () => void;
  // CHELSA 2.1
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
  // GeoTIFF personalizado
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
  // Módulo de visualización cartográfica BIO1–BIO19
  primaryRasterStyle: RasterLayerStyle;
  primaryRasterOverlay: RenderedRasterOverlay | null;
  compareEnabled: boolean;
  compareRasterStyle: RasterLayerStyle;
  compareRasterOverlay: RenderedRasterOverlay | null;
  rasterRendering: boolean;
  rasterRenderError: string | null;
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
  // Módulo de comparación bioclimática de localidades
  bioclimPointResult: BioclimPointResult;
  comparisonLocalities: BioclimLocalityRecord[];
  savedCollections: LocalityCollection[];
  activeCollectionId: string | null;
  addingLocalityByClick: boolean;
  comparisonStatusMessage: { type: 'info' | 'error'; text: string } | null;
  onAddCurrentPointToComparison: () => void;
  onUpdateLocalityName: (id: string, name: string) => void;
  onUpdateLocalityColor: (id: string, color: string) => void;
  onRemoveLocality: (id: string) => void;
  onClearWorkingLocalities: () => void;
  onFocusLocality: (coords: Coordinates) => void;
  onSaveCollection: (name: string) => void;
  onLoadCollection: (id: string) => void;
  onDeleteCollection: (id: string) => void;
  onOpenComparisonWorkspace: () => void;
}

export function LeftToolsPanel({
  isOpen,
  basemap,
  toolMode,
  selectedLocation,
  measurement,
  layers,
  onClose,
  onBasemapChange,
  onToolModeChange,
  onManualCoordinateSubmit,
  onSelectSearchResult,
  onResetMexico,
  onToggleLayer,
  onUndoMeasurementVertex,
  onFinishMeasurement,
  onClearMeasurement,
  climateSource,
  onClimateSourceChange,
  bioclimSourceMode,
  bioclimRemoteUrl,
  bioclimSourceLoading,
  bioclimSourceError,
  bioclimDiagnostics,
  activeDiagnostics,
  layerDiagnostics,
  bioclimRemoteProbe,
  bioclimPixel,
  onBioclimSourceModeChange,
  onBioclimRemoteUrlChange,
  onLoadLocalGeoTiff,
  onConnectRemoteGeoTiff,
  onUnloadGeoTiff,
  onFocusRasterCoverage,
  chelsaHostingMode,
  chelsaIsCogHosting,
  chelsaBaseUrl,
  chelsaMultibandUrl,
  chelsaMultibandScaleProfile,
  chelsaBio1Probe,
  chelsaProbingBio1,
  chelsaDiagnostics,
  chelsaMultibandLoading,
  chelsaMultibandError,
  onChelsaHostingModeChange,
  onChelsaBaseUrlChange,
  onChelsaMultibandUrlChange,
  onChelsaMultibandScaleProfileChange,
  onRunChelsaBio1Test,
  onChelsaLoadLocalMultiband,
  onChelsaConnectRemoteMultiband,
  onChelsaUnloadMultiband,
  customDiagnostics,
  customLoading,
  customError,
  customScaleProfile,
  customScale,
  customOffset,
  customRemoteUrl,
  customDatasetName,
  customPeriod,
  onCustomScaleProfileChange,
  onCustomScaleChange,
  onCustomOffsetChange,
  onCustomRemoteUrlChange,
  onCustomDatasetNameChange,
  onCustomPeriodChange,
  onCustomLoadLocalFile,
  onCustomConnectRemoteUrl,
  onCustomUnloadSource,
  primaryRasterStyle,
  primaryRasterOverlay,
  compareEnabled,
  compareRasterStyle,
  compareRasterOverlay,
  rasterRendering,
  rasterRenderError,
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
  bioclimPointResult,
  comparisonLocalities,
  savedCollections,
  activeCollectionId,
  addingLocalityByClick,
  comparisonStatusMessage,
  onAddCurrentPointToComparison,
  onUpdateLocalityName,
  onUpdateLocalityColor,
  onRemoveLocality,
  onClearWorkingLocalities,
  onFocusLocality,
  onSaveCollection,
  onLoadCollection,
  onDeleteCollection,
  onOpenComparisonWorkspace,
}: LeftToolsPanelProps) {
  // Estado de búsqueda de localidades
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GeocodingResult[]>([]);
  const [searchStatus, setSearchStatus] = useState<'idle' | 'loading' | 'loaded' | 'error'>('idle');
  const [searchError, setSearchError] = useState<string | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);

  // Estado de coordenadas manuales
  const [latInput, setLatInput] = useState('');
  const [lngInput, setLngInput] = useState('');
  const [latError, setLatError] = useState<string | undefined>();
  const [lngError, setLngError] = useState<string | undefined>();

  // Sincronizar campos de latitud/longitud cuando cambia el punto seleccionado
  useEffect(() => {
    if (selectedLocation) {
      setLatInput(formatDecimalCoord(selectedLocation.coordinates.lat, 6));
      setLngInput(formatDecimalCoord(selectedLocation.coordinates.lng, 6));
      setLatError(undefined);
      setLngError(undefined);
    }
  }, [selectedLocation]);

  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
    };
  }, []);

  const handleSearchSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearchError('Escriba al menos 2 caracteres para buscar una localidad.');
      setSearchStatus('error');
      return;
    }

    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    setSearchStatus('loading');
    setSearchError(null);

    try {
      const results = await searchLocalities(trimmed, controller.signal);
      if (controller.signal.aborted) return;
      setSearchResults(results);
      setSearchStatus('loaded');
    } catch (err: unknown) {
      if (controller.signal.aborted) return;
      setSearchResults([]);
      setSearchStatus('error');
      setSearchError(
        err instanceof Error
          ? err.message
          : 'No fue posible completar la búsqueda de localidades.',
      );
    }
  };

  const handleClearSearch = () => {
    searchAbortRef.current?.abort();
    setSearchQuery('');
    setSearchResults([]);
    setSearchStatus('idle');
    setSearchError(null);
  };

  const handleCoordinateFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validation = validateManualCoordinates(latInput, lngInput);
    setLatError(validation.latError);
    setLngError(validation.lngError);

    if (validation.valid && validation.coordinates) {
      onManualCoordinateSubmit(validation.coordinates);
    }
  };

  if (!isOpen) return null;

  const isMeasuring = toolMode === 'measure-distance' || toolMode === 'measure-area';
  const minVerticesToFinish = toolMode === 'measure-area' ? 3 : 2;
  const canFinishMeasurement =
    isMeasuring && !measurement.isFinished && measurement.vertices.length >= minVerticesToFinish;

  return (
    <aside
      aria-label="Panel izquierdo de herramientas y capas"
      className="fixed lg:static inset-y-[52px] left-0 z-20 w-[316px] xl:w-[336px] shrink-0 h-[calc(100vh-52px)] lg:h-full flex flex-col bg-white dark:bg-[#111822] border-r border-slate-200 dark:border-slate-800"
    >
      {/* Encabezado del panel */}
      <div className="h-11 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
        <h2 className="text-[13px] font-semibold text-slate-900 dark:text-slate-100">
          Herramientas y capas
        </h2>
        <button
          type="button"
          onClick={onClose}
          title="Plegar panel izquierdo"
          aria-label="Plegar panel izquierdo"
          className="w-8 h-8 inline-flex items-center justify-center rounded text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-teal-600"
        >
          <PanelLeftClose className="w-4 h-4" />
        </button>
      </div>

      {/* Contenido desplazable */}
      <div className="flex-1 overflow-y-auto bioclima-scroll divide-y divide-slate-200 dark:divide-slate-800">
        {/* 0. Selector de fuente climática (WorldClim 2.1 / CHELSA 2.1 / Comparación / Personalizado) */}
        <ClimateSourcePanel
          climateSource={climateSource}
          onClimateSourceChange={onClimateSourceChange}
          wcSourceMode={bioclimSourceMode}
          wcRemoteUrl={bioclimRemoteUrl}
          wcSourceLoading={bioclimSourceLoading}
          wcSourceError={bioclimSourceError}
          wcDiagnostics={bioclimDiagnostics}
          wcRemoteProbe={bioclimRemoteProbe}
          onWcSourceModeChange={onBioclimSourceModeChange}
          onWcRemoteUrlChange={onBioclimRemoteUrlChange}
          onWcLoadLocalFile={onLoadLocalGeoTiff}
          onWcConnectRemoteUrl={onConnectRemoteGeoTiff}
          onWcUnloadSource={onUnloadGeoTiff}
          onFocusRasterCoverage={onFocusRasterCoverage}
          chelsaHostingMode={chelsaHostingMode}
          chelsaIsCogHosting={chelsaIsCogHosting}
          chelsaBaseUrl={chelsaBaseUrl}
          chelsaMultibandUrl={chelsaMultibandUrl}
          chelsaMultibandScaleProfile={chelsaMultibandScaleProfile}
          chelsaBio1Probe={chelsaBio1Probe}
          chelsaProbingBio1={chelsaProbingBio1}
          chelsaDiagnostics={chelsaDiagnostics}
          chelsaMultibandLoading={chelsaMultibandLoading}
          chelsaMultibandError={chelsaMultibandError}
          onChelsaHostingModeChange={onChelsaHostingModeChange}
          onChelsaBaseUrlChange={onChelsaBaseUrlChange}
          onChelsaMultibandUrlChange={onChelsaMultibandUrlChange}
          onChelsaMultibandScaleProfileChange={onChelsaMultibandScaleProfileChange}
          onRunChelsaBio1Test={onRunChelsaBio1Test}
          onChelsaLoadLocalMultiband={onChelsaLoadLocalMultiband}
          onChelsaConnectRemoteMultiband={onChelsaConnectRemoteMultiband}
          onChelsaUnloadMultiband={onChelsaUnloadMultiband}
          customDiagnostics={customDiagnostics}
          customLoading={customLoading}
          customError={customError}
          customScaleProfile={customScaleProfile}
          customScale={customScale}
          customOffset={customOffset}
          customRemoteUrl={customRemoteUrl}
          customDatasetName={customDatasetName}
          customPeriod={customPeriod}
          onCustomScaleProfileChange={onCustomScaleProfileChange}
          onCustomScaleChange={onCustomScaleChange}
          onCustomOffsetChange={onCustomOffsetChange}
          onCustomRemoteUrlChange={onCustomRemoteUrlChange}
          onCustomDatasetNameChange={onCustomDatasetNameChange}
          onCustomPeriodChange={onCustomPeriodChange}
          onCustomLoadLocalFile={onCustomLoadLocalFile}
          onCustomConnectRemoteUrl={onCustomConnectRemoteUrl}
          onCustomUnloadSource={onCustomUnloadSource}
        />

        {/* 0b. Visualización cartográfica de las 19 variables bioclimáticas */}
        <BioclimLayerSelectorPanel
          diagnostics={layerDiagnostics}
          primaryStyle={primaryRasterStyle}
          primaryOverlay={primaryRasterOverlay}
          compareEnabled={compareEnabled}
          compareStyle={compareRasterStyle}
          compareOverlay={compareRasterOverlay}
          isRendering={rasterRendering}
          renderError={rasterRenderError}
          onSelectPrimaryBand={onSelectPrimaryBand}
          onTogglePrimaryVisibility={onTogglePrimaryVisibility}
          onSetPrimaryOpacity={onSetPrimaryOpacity}
          onSetPrimaryRamp={onSetPrimaryRamp}
          onSetPrimaryClassification={onSetPrimaryClassification}
          onSetPrimaryClassCount={onSetPrimaryClassCount}
          onSetPrimaryManualRange={onSetPrimaryManualRange}
          onToggleCompareEnabled={onToggleCompareEnabled}
          onSelectCompareBand={onSelectCompareBand}
          onSetCompareOpacity={onSetCompareOpacity}
          onSetCompareRamp={onSetCompareRamp}
          onSetCompareClassification={onSetCompareClassification}
          onSetCompareClassCount={onSetCompareClassCount}
          onSetCompareManualRange={onSetCompareManualRange}
        />

        {/* 0c. Módulo de comparación bioclimática de localidades */}
        <LocalityCollectionPanel
          localities={comparisonLocalities}
          savedCollections={savedCollections}
          activeCollectionId={activeCollectionId}
          addingByClick={addingLocalityByClick}
          statusMessage={comparisonStatusMessage}
          diagnostics={activeDiagnostics}
          selectedLocation={selectedLocation}
          pointResult={bioclimPointResult}
          toolMode={toolMode}
          onActivateMultiClickMode={() =>
            onToolModeChange(toolMode === 'add-locality' ? 'select' : 'add-locality')
          }
          onAddCurrentPoint={onAddCurrentPointToComparison}
          onUpdateName={onUpdateLocalityName}
          onUpdateColor={onUpdateLocalityColor}
          onRemoveLocality={onRemoveLocality}
          onClearWorking={onClearWorkingLocalities}
          onFocusLocality={onFocusLocality}
          onSaveCollection={onSaveCollection}
          onLoadCollection={onLoadCollection}
          onDeleteCollection={onDeleteCollection}
          onOpenComparisonWorkspace={onOpenComparisonWorkspace}
        />

        {/* 1. Búsqueda de localidades */}
        <section className="p-4 space-y-3" aria-labelledby="section-locality-search">
          <h3
            id="section-locality-search"
            className="text-xs font-semibold text-slate-800 dark:text-slate-200"
          >
            Búsqueda de localidades
          </h3>

          <form onSubmit={handleSearchSubmit} className="space-y-2">
            <div className="relative flex items-center gap-1.5">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Ej. Xalapa, Oaxaca, Nevado de Toluca"
                  aria-label="Nombre de localidad o sitio geográfico"
                  className="w-full h-9 pl-8 pr-7 text-xs bg-slate-50 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={handleClearSearch}
                    aria-label="Limpiar búsqueda"
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-6 h-6 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                disabled={searchStatus === 'loading'}
                className="h-9 px-3 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-60 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
              >
                {searchStatus === 'loading' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  'Buscar'
                )}
              </button>
            </div>
          </form>

          {searchStatus === 'error' && searchError && (
            <p role="alert" className="text-xs text-rose-700 dark:text-rose-400 leading-relaxed">
              {searchError}
            </p>
          )}

          {searchStatus === 'loaded' && searchResults.length === 0 && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No se encontraron localidades coincidentes.
            </p>
          )}

          {searchResults.length > 0 && (
            <ul
              aria-label="Resultados de localidades"
              className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden bg-slate-50/70 dark:bg-[#0B1117]/70"
            >
              {searchResults.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => onSelectSearchResult(item)}
                    className="w-full text-left px-3 py-2 hover:bg-teal-50/70 dark:hover:bg-teal-950/40 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-teal-600"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-medium text-slate-900 dark:text-slate-100 leading-snug">
                        {item.primaryName}
                      </span>
                      <MapPin className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
                    </div>
                    {item.secondaryContext && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate mt-0.5">
                        {item.secondaryContext}
                      </p>
                    )}
                    <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-1">
                      {formatDecimalCoord(item.coordinates.lat, 5)}°,{' '}
                      {formatDecimalCoord(item.coordinates.lng, 5)}°
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* 2. Introducción manual de latitud y longitud */}
        <section className="p-4 space-y-3" aria-labelledby="section-manual-coords">
          <div className="flex items-baseline justify-between gap-2">
            <h3
              id="section-manual-coords"
              className="text-xs font-semibold text-slate-800 dark:text-slate-200"
            >
              Coordenadas manuales
            </h3>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              WGS 84 · Grados decimales
            </span>
          </div>

          <form onSubmit={handleCoordinateFormSubmit} className="space-y-3" noValidate>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label
                  htmlFor="bioclima-lat-input"
                  className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                >
                  Latitud (-90 a 90)
                </label>
                <input
                  id="bioclima-lat-input"
                  type="text"
                  inputMode="decimal"
                  value={latInput}
                  onChange={(e) => {
                    setLatInput(e.target.value);
                    if (latError) setLatError(undefined);
                  }}
                  placeholder="19.432608"
                  aria-invalid={Boolean(latError)}
                  className={`w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-slate-50 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border rounded-md focus:outline-none ${
                    latError
                      ? 'border-rose-500 dark:border-rose-400'
                      : 'border-slate-200 dark:border-slate-700 focus:border-teal-600 dark:focus:border-teal-400'
                  }`}
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="bioclima-lng-input"
                  className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                >
                  Longitud (-180 a 180)
                </label>
                <input
                  id="bioclima-lng-input"
                  type="text"
                  inputMode="decimal"
                  value={lngInput}
                  onChange={(e) => {
                    setLngInput(e.target.value);
                    if (lngError) setLngError(undefined);
                  }}
                  placeholder="-99.133209"
                  aria-invalid={Boolean(lngError)}
                  className={`w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-slate-50 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border rounded-md focus:outline-none ${
                    lngError
                      ? 'border-rose-500 dark:border-rose-400'
                      : 'border-slate-200 dark:border-slate-700 focus:border-teal-600 dark:focus:border-teal-400'
                  }`}
                />
              </div>
            </div>

            {(latError || lngError) && (
              <div role="alert" className="space-y-0.5 text-[11.5px] text-rose-700 dark:text-rose-400">
                {latError && <p>{latError}</p>}
                {lngError && <p>{lngError}</p>}
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="submit"
                className="flex-1 h-9 px-3 bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
              >
                Ubicar punto
              </button>
              <button
                type="button"
                onClick={onResetMexico}
                title="Restablecer vista centrada en México"
                className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>México</span>
              </button>
            </div>
          </form>
        </section>

        {/* 3. Herramientas de interacción y medición */}
        <section className="p-4 space-y-3" aria-labelledby="section-map-tools">
          <h3
            id="section-map-tools"
            className="text-xs font-semibold text-slate-800 dark:text-slate-200"
          >
            Herramientas cartográficas
          </h3>

          <div role="radiogroup" aria-label="Modo de interacción con el mapa" className="space-y-1.5">
            {[
              {
                id: 'select' as const,
                label: 'Selección de punto',
                description: 'Haga clic en el mapa para ubicar y consultar coordenadas y BIO1–BIO19.',
                icon: Crosshair,
              },
              {
                id: 'identify' as const,
                label: 'Identificar valor ráster',
                description: 'Inspeccione sobre el mapa el valor original del píxel de la capa activa.',
                icon: Pipette,
              },
              {
                id: 'measure-distance' as const,
                label: 'Medición de distancias',
                description: 'Trace segmentos geodésicos en metros y kilómetros.',
                icon: Ruler,
              },
              {
                id: 'measure-area' as const,
                label: 'Medición de superficies',
                description: 'Delimite un polígono para calcular área y perímetro.',
                icon: Pentagon,
              },
            ].map((tool) => {
              const Icon = tool.icon;
              const isActive = toolMode === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  role="radio"
                  aria-checked={isActive}
                  onClick={() => onToolModeChange(tool.id)}
                  className={`w-full text-left px-3 py-2.5 rounded-md border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 ${
                    isActive
                      ? 'bg-teal-50/80 dark:bg-teal-950/40 border-teal-600/60 dark:border-teal-500/60'
                      : 'bg-transparent border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive
                          ? 'text-teal-700 dark:text-teal-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    />
                    <span
                      className={`text-xs font-medium ${
                        isActive
                          ? 'text-teal-950 dark:text-teal-100'
                          : 'text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {tool.label}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 pl-6 leading-snug">
                    {tool.description}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Acciones rápidas cuando hay medición activa */}
          {isMeasuring && (
            <div className="pt-1 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={onUndoMeasurementVertex}
                disabled={measurement.vertices.length === 0}
                className="h-8 px-2.5 inline-flex items-center gap-1.5 text-[11.5px] font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 disabled:opacity-40 rounded transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span>Deshacer</span>
              </button>

              <button
                type="button"
                onClick={onFinishMeasurement}
                disabled={!canFinishMeasurement}
                className="h-8 px-2.5 inline-flex items-center gap-1.5 text-[11.5px] font-medium text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/60 hover:bg-teal-100 dark:hover:bg-teal-900/60 disabled:opacity-40 border border-teal-200 dark:border-teal-800 rounded transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Finalizar</span>
              </button>

              <button
                type="button"
                onClick={onClearMeasurement}
                disabled={measurement.vertices.length === 0}
                className="h-8 px-2.5 inline-flex items-center gap-1.5 text-[11.5px] font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 disabled:opacity-40 rounded transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Borrar</span>
              </button>
            </div>
          )}
        </section>

        {/* 4. Selector de mapas base */}
        <section className="p-4 space-y-3" aria-labelledby="section-basemaps">
          <h3
            id="section-basemaps"
            className="text-xs font-semibold text-slate-800 dark:text-slate-200"
          >
            Mapas base
          </h3>

          <div role="radiogroup" aria-label="Selección de mapa base" className="space-y-1.5">
            {BASEMAP_LIST.map((layer) => {
              const isSelected = basemap === layer.id;
              return (
                <button
                  key={layer.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => onBasemapChange(layer.id)}
                  className={`w-full text-left px-3 py-2 rounded-md border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 ${
                    isSelected
                      ? 'bg-slate-100/90 dark:bg-slate-800/90 border-teal-600/60 dark:border-teal-500/60'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-900 dark:text-slate-100">
                      {layer.name}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {layer.provider}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 leading-snug">
                    {layer.shortDescription}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* 5. Capas vectoriales activas */}
        <section className="p-4 space-y-2.5" aria-labelledby="section-active-layers">
          <h3
            id="section-active-layers"
            className="text-xs font-semibold text-slate-800 dark:text-slate-200"
          >
            Capas cartográficas activas
          </h3>

          <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
            <span className="flex items-center gap-2.5 min-w-0">
              <input
                type="checkbox"
                checked={layers.selectedPointMarker}
                onChange={() => onToggleLayer('selectedPointMarker')}
                className="w-4 h-4 accent-teal-700 dark:accent-teal-500 rounded cursor-pointer"
              />
              <span className="text-xs text-slate-700 dark:text-slate-300 truncate">
                Marcador del punto seleccionado
              </span>
            </span>
            <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
              {selectedLocation ? '1' : '0'}
            </span>
          </label>

          <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
            <span className="flex items-center gap-2.5 min-w-0">
              <input
                type="checkbox"
                checked={layers.measurementOverlay}
                onChange={() => onToggleLayer('measurementOverlay')}
                className="w-4 h-4 accent-teal-700 dark:accent-teal-500 rounded cursor-pointer"
              />
              <span className="text-xs text-slate-700 dark:text-slate-300 truncate">
                Geometrías de medición
              </span>
            </span>
            <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
              {measurement.vertices.length} vért.
            </span>
          </label>

          <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
            <span className="flex items-center gap-2.5 min-w-0">
              <input
                type="checkbox"
                checked={layers.bioclimPixelExtent}
                onChange={() => onToggleLayer('bioclimPixelExtent')}
                className="w-4 h-4 accent-teal-700 dark:accent-teal-500 rounded cursor-pointer"
              />
              <span className="text-xs text-slate-700 dark:text-slate-300 truncate">
                Extensión del píxel consultado
              </span>
            </span>
            <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
              {bioclimPixel ? '1 px' : '0'}
            </span>
          </label>

          <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
            <span className="flex items-center gap-2.5 min-w-0">
              <input
                type="checkbox"
                checked={layers.bioclimRasterCoverage}
                onChange={() => onToggleLayer('bioclimRasterCoverage')}
                className="w-4 h-4 accent-teal-700 dark:accent-teal-500 rounded cursor-pointer"
              />
              <span className="text-xs text-slate-700 dark:text-slate-300 truncate">
                Cobertura del archivo GeoTIFF
              </span>
            </span>
            <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
              {bioclimDiagnostics ? 'Activa' : '—'}
            </span>
          </label>

          <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
            <span className="flex items-center gap-2.5 min-w-0">
              <input
                type="checkbox"
                checked={layers.comparisonLocalities}
                onChange={() => onToggleLayer('comparisonLocalities')}
                className="w-4 h-4 accent-teal-700 dark:accent-teal-500 rounded cursor-pointer"
              />
              <span className="text-xs text-slate-700 dark:text-slate-300 truncate">
                Localidades en comparación
              </span>
            </span>
            <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
              {comparisonLocalities.length}
            </span>
          </label>
        </section>
      </div>
    </aside>
  );
}
