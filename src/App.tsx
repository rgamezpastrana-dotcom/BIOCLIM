import { useCallback, useMemo, useState } from 'react';
import { BioclimComparisonWorkspace } from './components/comparison/BioclimComparisonWorkspace';
import { HeaderBar } from './components/layout/HeaderBar';
import { MapViewport } from './components/map/MapViewport';
import { LeftToolsPanel } from './components/panels/LeftToolsPanel';
import { RightResultsPanel } from './components/panels/RightResultsPanel';
import { CHELSA_OFFICIAL_BASE_URL } from './config/chelsa';
import { useBioclimaticCharacterization } from './hooks/useBioclimaticCharacterization';
import { useCartographyState } from './hooks/useCartographyState';
import { useChelsaSource } from './hooks/useChelsaSource';
import { useLocalityComparison } from './hooks/useLocalityComparison';
import {
  type MapGeographicBounds,
  useRasterVisualization,
} from './hooks/useRasterVisualization';
import { useTheme } from './hooks/useTheme';
import {
  chelsaStateToBioclimPointResult,
  sharedChelsaCogClient,
} from './services/chelsaGeoTiffService';
import type { BioclimPointResult } from './types/bioclima';
import type { ClimateSourceMode } from './types/chelsa';
import type { Coordinates, GeocodingResult } from './types/geo';

function getInitialPanelState(): boolean {
  if (typeof window === 'undefined') return true;
  return window.innerWidth >= 1024;
}

export default function App() {
  const { theme, isDark, toggleTheme } = useTheme();
  const cartography = useCartographyState();
  const [climateSource, setClimateSource] = useState<ClimateSourceMode>('worldclim');

  const bioclima = useBioclimaticCharacterization(
    cartography.selectedLocation?.coordinates ?? null,
  );
  const chelsa = useChelsaSource(
    climateSource,
    cartography.selectedLocation?.coordinates ?? null,
  );

  // Fuente activa para consultas puntuales, comparación de localidades y diagnóstico
  const activeDiagnostics = useMemo(() => {
    if (climateSource === 'chelsa') return chelsa.chelsaDiagnostics;
    if (climateSource === 'custom') return chelsa.customDiagnostics;
    if (climateSource === 'compare-sources') {
      return bioclima.diagnostics ?? chelsa.chelsaDiagnostics;
    }
    return bioclima.diagnostics;
  }, [
    climateSource,
    bioclima.diagnostics,
    chelsa.chelsaDiagnostics,
    chelsa.customDiagnostics,
  ]);

  const activePointResult = useMemo(() => {
    if (climateSource === 'chelsa') return chelsa.chelsaPointResult;
    if (climateSource === 'custom') return chelsa.customPointResult;
    if (climateSource === 'compare-sources') {
      return bioclima.pointResult.status === 'ok'
        ? bioclima.pointResult
        : chelsa.chelsaPointResult;
    }
    return bioclima.pointResult;
  }, [
    climateSource,
    bioclima.pointResult,
    chelsa.chelsaPointResult,
    chelsa.customPointResult,
  ]);

  // Ráster multibanda activo para visualización cartográfica de capas
  const activeRasterImage = useMemo(() => {
    if (climateSource === 'chelsa') return chelsa.chelsaMultibandImage;
    if (climateSource === 'custom') return chelsa.customImage;
    return bioclima.rasterImage;
  }, [climateSource, bioclima.rasterImage, chelsa.chelsaMultibandImage, chelsa.customImage]);

  const activeRasterDiagnosticsForLayers = useMemo(() => {
    if (climateSource === 'chelsa') {
      return chelsa.chelsaMultibandImage ? chelsa.chelsaDiagnostics : null;
    }
    if (climateSource === 'custom') return chelsa.customDiagnostics;
    return bioclima.diagnostics;
  }, [
    climateSource,
    bioclima.diagnostics,
    chelsa.chelsaMultibandImage,
    chelsa.chelsaDiagnostics,
    chelsa.customDiagnostics,
  ]);

  const [mapBounds, setMapBounds] = useState<MapGeographicBounds | null>(null);
  const visualization = useRasterVisualization(
    activeRasterImage,
    activeRasterDiagnosticsForLayers,
    mapBounds,
  );
  const comparison = useLocalityComparison();

  const [leftPanelOpen, setLeftPanelOpen] = useState<boolean>(getInitialPanelState);
  const [rightPanelOpen, setRightPanelOpen] = useState<boolean>(getInitialPanelState);
  const [comparisonOpen, setComparisonOpen] = useState<boolean>(false);

  const handleManualCoordinateSubmit = (coords: Coordinates) => {
    cartography.selectPoint(coords, 'manual-input', {
      flyToPoint: true,
      targetZoom: Math.max(cartography.viewport.zoom, 10),
    });
  };

  const handleSelectSearchResult = (result: GeocodingResult) => {
    const bounds: [[number, number], [number, number]] | undefined = result.boundingBox
      ? [
          [result.boundingBox[0], result.boundingBox[2]],
          [result.boundingBox[1], result.boundingBox[3]],
        ]
      : undefined;

    cartography.selectPoint(result.coordinates, 'locality-search', {
      preloadedLocality: result.locality,
      flyToPoint: true,
      bounds,
      targetZoom: 11,
    });
  };

  const handleMapSelectPoint = (coords: Coordinates) => {
    cartography.selectPoint(coords, 'map-click');
  };

  const handleMarkerDragEnd = (coords: Coordinates) => {
    cartography.selectPoint(coords, 'marker-drag');
  };

  const extractChelsaCogPointForLocality = useCallback(
    async (coords: Coordinates): Promise<BioclimPointResult> => {
      const effectiveBase = chelsa.baseUrl.trim() || CHELSA_OFFICIAL_BASE_URL;
      const res = await sharedChelsaCogClient.extractAll19Variables(coords, {
        baseUrl: effectiveBase,
        concurrency: 4,
      });
      const outOfBounds = res.readings.every((b) => b.status === 'out-of-bounds');
      const okCount = res.readings.filter((b) => b.status === 'ok').length;
      const failedCount = res.readings.filter((b) => b.status === 'error').length;
      const nodataCount = res.readings.filter((b) => b.status === 'nodata').length;
      const status = outOfBounds
        ? 'out-of-bounds'
        : okCount === 0 && failedCount === 19
          ? 'error'
          : okCount === 0 && nodataCount > 0
            ? 'all-nodata'
            : 'ok';

      return chelsaStateToBioclimPointResult({
        status,
        queryCoords: coords,
        pixel: res.pixel,
        completedCount: 19,
        totalCount: 19,
        failedCount,
        activeBioNumbers: [],
        bands: res.readings,
        readDurationMs: res.durationMs,
      });
    },
    [chelsa.baseUrl],
  );

  const handleAddLocalityClick = (coords: Coordinates) => {
    const useChelsaCogFallback =
      !activeRasterImage &&
      (climateSource === 'chelsa' || climateSource === 'compare-sources') &&
      chelsa.isCogHosting;

    void comparison.addLocalityByMapClick(
      coords,
      activeRasterImage,
      activeDiagnostics,
      useChelsaCogFallback ? extractChelsaCogPointForLocality : undefined,
    );
  };

  const handleAddCurrentPointToComparison = () => {
    comparison.addFromCurrentPoint(
      cartography.selectedLocation,
      activePointResult,
      activeDiagnostics,
    );
  };

  const handleFocusLocality = (coords: Coordinates) => {
    const delta = 0.08;
    cartography.focusBounds(
      [
        [coords.lat - delta, coords.lng - delta],
        [coords.lat + delta, coords.lng + delta],
      ],
      11,
    );
  };

  const handleFocusRasterCoverage = () => {
    const targetDiag = activeRasterDiagnosticsForLayers ?? bioclima.diagnostics;
    if (!targetDiag) return;
    const [minLng, minLat, maxLng, maxLat] = targetDiag.bbox;
    if (!cartography.layers.bioclimRasterCoverage) {
      cartography.toggleLayerVisibility('bioclimRasterCoverage');
    }
    cartography.focusBounds(
      [
        [minLat, minLng],
        [maxLat, maxLng],
      ],
      6,
    );
  };

  const handleZoomToPixel = (bounds: [[number, number], [number, number]]) => {
    if (!cartography.layers.bioclimPixelExtent) {
      cartography.toggleLayerVisibility('bioclimPixelExtent');
    }
    cartography.focusBounds(bounds, 15);
  };

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-slate-50 dark:bg-[#0B1117] text-slate-900 dark:text-slate-100">
      <HeaderBar
        theme={theme}
        leftPanelOpen={leftPanelOpen}
        rightPanelOpen={rightPanelOpen}
        comparisonOpen={comparisonOpen}
        localityCount={comparison.localities.length}
        onToggleTheme={toggleTheme}
        onToggleLeftPanel={() => setLeftPanelOpen((prev) => !prev)}
        onToggleRightPanel={() => setRightPanelOpen((prev) => !prev)}
        onToggleComparison={() => setComparisonOpen((prev) => !prev)}
      />

      <main className="relative flex-1 min-h-0 flex overflow-hidden">
        <LeftToolsPanel
          isOpen={leftPanelOpen}
          basemap={cartography.basemap}
          toolMode={cartography.toolMode}
          selectedLocation={cartography.selectedLocation}
          measurement={cartography.measurement}
          layers={cartography.layers}
          onClose={() => setLeftPanelOpen(false)}
          onBasemapChange={cartography.setBasemap}
          onToolModeChange={cartography.setToolMode}
          onManualCoordinateSubmit={handleManualCoordinateSubmit}
          onSelectSearchResult={handleSelectSearchResult}
          onResetMexico={cartography.resetToMexico}
          onToggleLayer={cartography.toggleLayerVisibility}
          onUndoMeasurementVertex={cartography.undoMeasurementVertex}
          onFinishMeasurement={cartography.finishMeasurement}
          onClearMeasurement={cartography.clearMeasurement}
          climateSource={climateSource}
          onClimateSourceChange={setClimateSource}
          bioclimSourceMode={bioclima.sourceMode}
          bioclimRemoteUrl={bioclima.remoteUrl}
          bioclimSourceLoading={bioclima.sourceLoading}
          bioclimSourceError={bioclima.sourceError}
          bioclimDiagnostics={bioclima.diagnostics}
          activeDiagnostics={activeDiagnostics}
          layerDiagnostics={activeRasterDiagnosticsForLayers}
          bioclimRemoteProbe={bioclima.remoteProbe}
          bioclimPixel={activePointResult.pixel}
          onBioclimSourceModeChange={bioclima.setSourceMode}
          onBioclimRemoteUrlChange={bioclima.setRemoteUrl}
          onLoadLocalGeoTiff={bioclima.loadLocalFile}
          onConnectRemoteGeoTiff={bioclima.connectRemoteUrl}
          onUnloadGeoTiff={bioclima.unloadSource}
          onFocusRasterCoverage={handleFocusRasterCoverage}
          chelsaHostingMode={chelsa.hostingMode}
          chelsaIsCogHosting={chelsa.isCogHosting}
          chelsaBaseUrl={chelsa.baseUrl}
          chelsaMultibandUrl={chelsa.multibandRemoteUrl}
          chelsaMultibandScaleProfile={chelsa.chelsaMultibandScaleProfile}
          chelsaBio1Probe={chelsa.bio1Probe}
          chelsaProbingBio1={chelsa.probingBio1}
          chelsaDiagnostics={chelsa.chelsaDiagnostics}
          chelsaMultibandLoading={chelsa.chelsaMultibandLoading}
          chelsaMultibandError={chelsa.chelsaMultibandError}
          onChelsaHostingModeChange={chelsa.setHostingMode}
          onChelsaBaseUrlChange={chelsa.setBaseUrl}
          onChelsaMultibandUrlChange={chelsa.setMultibandRemoteUrl}
          onChelsaMultibandScaleProfileChange={chelsa.setChelsaMultibandScaleProfile}
          onRunChelsaBio1Test={() => void chelsa.runBio1ConnectivityTest()}
          onChelsaLoadLocalMultiband={(file) => void chelsa.loadChelsaMultibandLocal(file)}
          onChelsaConnectRemoteMultiband={(url) => void chelsa.connectChelsaMultibandRemote(url)}
          onChelsaUnloadMultiband={chelsa.unloadChelsaMultiband}
          customDiagnostics={chelsa.customDiagnostics}
          customLoading={chelsa.customLoading}
          customError={chelsa.customError}
          customScaleProfile={chelsa.customScaleProfile}
          customScale={chelsa.customScale}
          customOffset={chelsa.customOffset}
          customRemoteUrl={chelsa.customRemoteUrl}
          customDatasetName={chelsa.customDatasetName}
          customPeriod={chelsa.customPeriod}
          onCustomScaleProfileChange={chelsa.setCustomScaleProfile}
          onCustomScaleChange={chelsa.setCustomScale}
          onCustomOffsetChange={chelsa.setCustomOffset}
          onCustomRemoteUrlChange={chelsa.setCustomRemoteUrl}
          onCustomDatasetNameChange={chelsa.setCustomDatasetName}
          onCustomPeriodChange={chelsa.setCustomPeriod}
          onCustomLoadLocalFile={(file) => void chelsa.loadCustomLocalFile(file)}
          onCustomConnectRemoteUrl={(url) => void chelsa.connectCustomRemoteUrl(url)}
          onCustomUnloadSource={chelsa.unloadCustomSource}
          primaryRasterStyle={visualization.primaryStyle}
          primaryRasterOverlay={visualization.primaryOverlay}
          compareEnabled={visualization.compareEnabled}
          compareRasterStyle={visualization.compareStyle}
          compareRasterOverlay={visualization.compareOverlay}
          rasterRendering={visualization.isRendering}
          rasterRenderError={visualization.renderError}
          onSelectPrimaryBand={visualization.selectPrimaryBand}
          onTogglePrimaryVisibility={visualization.togglePrimaryVisibility}
          onSetPrimaryOpacity={visualization.setPrimaryOpacity}
          onSetPrimaryRamp={visualization.setPrimaryRamp}
          onSetPrimaryClassification={visualization.setPrimaryClassification}
          onSetPrimaryClassCount={visualization.setPrimaryClassCount}
          onSetPrimaryManualRange={visualization.setPrimaryManualRange}
          onToggleCompareEnabled={visualization.toggleCompareEnabled}
          onSelectCompareBand={visualization.selectCompareBand}
          onSetCompareOpacity={visualization.setCompareOpacity}
          onSetCompareRamp={visualization.setCompareRamp}
          onSetCompareClassification={visualization.setCompareClassification}
          onSetCompareClassCount={visualization.setCompareClassCount}
          onSetCompareManualRange={visualization.setCompareManualRange}
          bioclimPointResult={activePointResult}
          comparisonLocalities={comparison.localities}
          savedCollections={comparison.savedCollections}
          activeCollectionId={comparison.activeCollectionId}
          addingLocalityByClick={comparison.addingByClick}
          comparisonStatusMessage={comparison.statusMessage}
          onAddCurrentPointToComparison={handleAddCurrentPointToComparison}
          onUpdateLocalityName={comparison.updateLocalityName}
          onUpdateLocalityColor={comparison.updateLocalityColor}
          onRemoveLocality={comparison.removeLocality}
          onClearWorkingLocalities={comparison.clearWorkingCollection}
          onFocusLocality={handleFocusLocality}
          onSaveCollection={(name) => void comparison.saveCurrentCollection(name)}
          onLoadCollection={comparison.loadCollectionById}
          onDeleteCollection={(id) => void comparison.removeSavedCollectionById(id)}
          onOpenComparisonWorkspace={() => setComparisonOpen(true)}
        />

        <MapViewport
          basemap={cartography.basemap}
          toolMode={cartography.toolMode}
          selectedLocation={cartography.selectedLocation}
          measurement={cartography.measurement}
          layers={cartography.layers}
          bioclimPixel={activePointResult.pixel}
          rasterBbox={activeRasterDiagnosticsForLayers?.bbox ?? null}
          bioclimDiagnostics={activeRasterDiagnosticsForLayers}
          primaryRasterStyle={visualization.primaryStyle}
          primaryRasterOverlay={visualization.primaryOverlay}
          compareEnabled={visualization.compareEnabled}
          compareRasterStyle={visualization.compareStyle}
          compareRasterOverlay={visualization.compareOverlay}
          swipePercent={visualization.swipePercent}
          identifyLoading={visualization.identifyLoading}
          identifyResult={visualization.identifyResult}
          comparisonLocalities={comparison.localities}
          cursorCoords={cartography.cursorCoords}
          viewport={cartography.viewport}
          navigationCommand={cartography.navigationCommand}
          leftPanelOpen={leftPanelOpen}
          rightPanelOpen={rightPanelOpen}
          onToggleLeftPanel={() => setLeftPanelOpen((prev) => !prev)}
          onToggleRightPanel={() => setRightPanelOpen((prev) => !prev)}
          onViewportChange={cartography.setViewport}
          onBoundsChange={setMapBounds}
          onCursorMove={cartography.setCursorCoords}
          onMapSelectPoint={handleMapSelectPoint}
          onAddLocalityClick={handleAddLocalityClick}
          onIdentifyPoint={visualization.identifyAtPoint}
          onClearIdentify={visualization.clearIdentifyResult}
          onMarkerDragEnd={handleMarkerDragEnd}
          onAddMeasurementVertex={cartography.addMeasurementVertex}
          onFinishMeasurement={cartography.finishMeasurement}
          onResetMexico={cartography.resetToMexico}
          onSwipePercentChange={visualization.setSwipePercent}
        />

        <RightResultsPanel
          isOpen={rightPanelOpen}
          basemap={cartography.basemap}
          viewport={cartography.viewport}
          toolMode={cartography.toolMode}
          selectedLocation={cartography.selectedLocation}
          measurement={cartography.measurement}
          onClose={() => setRightPanelOpen(false)}
          onCenterOnPoint={cartography.centerOnSelectedPoint}
          onClearPoint={cartography.clearSelectedLocation}
          onUndoMeasurementVertex={cartography.undoMeasurementVertex}
          onFinishMeasurement={cartography.finishMeasurement}
          onClearMeasurement={cartography.clearMeasurement}
          climateSource={climateSource}
          bioclimDiagnostics={activeDiagnostics}
          bioclimRemoteProbe={bioclima.remoteProbe}
          bioclimPointResult={activePointResult}
          worldclimDiagnostics={bioclima.diagnostics}
          worldclimPointResult={bioclima.pointResult}
          chelsaDiagnostics={chelsa.chelsaDiagnostics}
          chelsaPointResult={chelsa.chelsaPointResult}
          chelsaQueryState={chelsa.chelsaQueryState}
          chelsaIsCogHosting={chelsa.isCogHosting}
          chelsaBio1Probe={chelsa.bio1Probe}
          onRetryChelsaVariable={(bioNum) => void chelsa.retrySingleChelsaVariable(bioNum)}
          showPixelExtent={cartography.layers.bioclimPixelExtent}
          onTogglePixelExtent={() => cartography.toggleLayerVisibility('bioclimPixelExtent')}
          onZoomToPixel={handleZoomToPixel}
        />

        <BioclimComparisonWorkspace
          isOpen={comparisonOpen}
          isDark={isDark}
          basemap={cartography.basemap}
          localities={comparison.localities}
          selectedVariableCodes={comparison.selectedVariableCodes}
          normalization={comparison.normalization}
          distanceMetric={comparison.distanceMetric}
          onClose={() => setComparisonOpen(false)}
          onToggleVariable={comparison.toggleVariableSelection}
          onApplyPreset={comparison.applyVariablePreset}
          onNormalizationChange={comparison.setNormalization}
          onDistanceMetricChange={comparison.setDistanceMetric}
        />
      </main>
    </div>
  );
}
