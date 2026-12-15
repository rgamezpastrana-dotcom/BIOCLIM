import { useState } from 'react';
import { BioclimComparisonWorkspace } from './components/comparison/BioclimComparisonWorkspace';
import { HeaderBar } from './components/layout/HeaderBar';
import { MapViewport } from './components/map/MapViewport';
import { LeftToolsPanel } from './components/panels/LeftToolsPanel';
import { RightResultsPanel } from './components/panels/RightResultsPanel';
import { useBioclimaticCharacterization } from './hooks/useBioclimaticCharacterization';
import { useCartographyState } from './hooks/useCartographyState';
import { useLocalityComparison } from './hooks/useLocalityComparison';
import {
  type MapGeographicBounds,
  useRasterVisualization,
} from './hooks/useRasterVisualization';
import { useTheme } from './hooks/useTheme';
import type { Coordinates, GeocodingResult } from './types/geo';

function getInitialPanelState(): boolean {
  if (typeof window === 'undefined') return true;
  return window.innerWidth >= 1024;
}

export default function App() {
  const { theme, isDark, toggleTheme } = useTheme();
  const cartography = useCartographyState();
  const bioclima = useBioclimaticCharacterization(
    cartography.selectedLocation?.coordinates ?? null,
  );
  const [mapBounds, setMapBounds] = useState<MapGeographicBounds | null>(null);
  const visualization = useRasterVisualization(
    bioclima.rasterImage,
    bioclima.diagnostics,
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

  const handleAddLocalityClick = (coords: Coordinates) => {
    void comparison.addLocalityByMapClick(
      coords,
      bioclima.rasterImage,
      bioclima.diagnostics,
    );
  };

  const handleAddCurrentPointToComparison = () => {
    comparison.addFromCurrentPoint(
      cartography.selectedLocation,
      bioclima.pointResult,
      bioclima.diagnostics,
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
    if (!bioclima.diagnostics) return;
    const [minLng, minLat, maxLng, maxLat] = bioclima.diagnostics.bbox;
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
          bioclimSourceMode={bioclima.sourceMode}
          bioclimRemoteUrl={bioclima.remoteUrl}
          bioclimSourceLoading={bioclima.sourceLoading}
          bioclimSourceError={bioclima.sourceError}
          bioclimDiagnostics={bioclima.diagnostics}
          bioclimRemoteProbe={bioclima.remoteProbe}
          bioclimPixel={bioclima.pointResult.pixel}
          onBioclimSourceModeChange={bioclima.setSourceMode}
          onBioclimRemoteUrlChange={bioclima.setRemoteUrl}
          onLoadLocalGeoTiff={bioclima.loadLocalFile}
          onConnectRemoteGeoTiff={bioclima.connectRemoteUrl}
          onUnloadGeoTiff={bioclima.unloadSource}
          onFocusRasterCoverage={handleFocusRasterCoverage}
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
          bioclimPointResult={bioclima.pointResult}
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
          bioclimPixel={bioclima.pointResult.pixel}
          rasterBbox={bioclima.diagnostics?.bbox ?? null}
          bioclimDiagnostics={bioclima.diagnostics}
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
          bioclimDiagnostics={bioclima.diagnostics}
          bioclimRemoteProbe={bioclima.remoteProbe}
          bioclimPointResult={bioclima.pointResult}
          showPixelExtent={cartography.layers.bioclimPixelExtent}
          onTogglePixelExtent={() => cartography.toggleLayerVisibility('bioclimPixelExtent')}
          onZoomToPixel={handleZoomToPixel}
        />

        <BioclimComparisonWorkspace
          isOpen={comparisonOpen}
          isDark={isDark}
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
