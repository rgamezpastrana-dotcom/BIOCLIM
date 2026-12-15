import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GeoTIFFImage } from 'geotiff';
import { getDefaultRampForVariable } from '../config/colorRamps';
import { BIOCLIM_VARIABLES } from '../config/worldclim';
import {
  clearVisualizationCache,
  identifyRasterValuesAtPoint,
  readViewportBandWindow,
  renderWindowToOverlay,
} from '../services/rasterVisualizationEngine';
import type { RasterSourceDiagnostics } from '../types/bioclima';
import type { Coordinates } from '../types/geo';
import type {
  ClassificationMode,
  ColorRampId,
  RasterIdentifyResult,
  RasterLayerStyle,
  RenderedRasterOverlay,
  VisualizationWindowData,
} from '../types/visualization';

export interface MapGeographicBounds {
  south: number;
  west: number;
  north: number;
  east: number;
}

function createDefaultLayerStyle(bandIndex: number, visible: boolean): RasterLayerStyle {
  const spec = BIOCLIM_VARIABLES[bandIndex] ?? BIOCLIM_VARIABLES[0];
  return {
    bandIndex,
    visible,
    opacity: 0.78,
    rampId: getDefaultRampForVariable(spec.code),
    classification: 'continuous',
    classCount: 7,
    manualMin: null,
    manualMax: null,
  };
}

export function useRasterVisualization(
  rasterImage: GeoTIFFImage | null,
  diagnostics: RasterSourceDiagnostics | null,
  mapBounds: MapGeographicBounds | null,
) {
  const [primaryStyle, setPrimaryStyle] = useState<RasterLayerStyle>(() =>
    createDefaultLayerStyle(0, false),
  );
  const [compareEnabled, setCompareEnabled] = useState<boolean>(false);
  const [compareStyle, setCompareStyle] = useState<RasterLayerStyle>(() =>
    createDefaultLayerStyle(11, true),
  );
  const [swipePercent, setSwipePercent] = useState<number>(50);

  const [primaryWindow, setPrimaryWindow] = useState<VisualizationWindowData | null>(null);
  const [compareWindow, setCompareWindow] = useState<VisualizationWindowData | null>(null);
  const [isRendering, setIsRendering] = useState<boolean>(false);
  const [renderError, setRenderError] = useState<string | null>(null);

  const [identifyResult, setIdentifyResult] = useState<RasterIdentifyResult | null>(null);
  const [identifyLoading, setIdentifyLoading] = useState<boolean>(false);

  const abortRef = useRef<AbortController | null>(null);
  const identifySeqRef = useRef(0);

  // Limpiar caché y activar visualización de BIO1 cuando se carga un nuevo archivo GeoTIFF
  useEffect(() => {
    clearVisualizationCache();
    setPrimaryWindow(null);
    setCompareWindow(null);
    setIdentifyResult(null);
    setRenderError(null);

    if (diagnostics) {
      setPrimaryStyle((prev) => ({
        ...prev,
        visible: true,
        manualMin: null,
        manualMax: null,
      }));
    } else {
      setCompareEnabled(false);
    }
  }, [diagnostics]);

  // Lectura por ventanas geográficas con cancelación y debounce para rendimiento fluido
  useEffect(() => {
    abortRef.current?.abort();

    if (!rasterImage || !diagnostics || !mapBounds || !primaryStyle.visible) {
      setPrimaryWindow(null);
      setCompareWindow(null);
      setIsRendering(false);
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;

    const debounceMs = diagnostics.sourceType === 'remote' ? 280 : 120;
    const timer = window.setTimeout(async () => {
      setIsRendering(true);
      setRenderError(null);

      try {
        const primaryData = await readViewportBandWindow(
          rasterImage,
          diagnostics,
          primaryStyle.bandIndex,
          mapBounds,
          controller.signal,
        );

        if (controller.signal.aborted) return;
        setPrimaryWindow(primaryData);

        if (compareEnabled) {
          const secondaryData = await readViewportBandWindow(
            rasterImage,
            diagnostics,
            compareStyle.bandIndex,
            mapBounds,
            controller.signal,
          );
          if (controller.signal.aborted) return;
          setCompareWindow(secondaryData);
        } else {
          setCompareWindow(null);
        }
      } catch (err: unknown) {
        if (controller.signal.aborted) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setRenderError(
          err instanceof Error
            ? err.message
            : 'No fue posible renderizar la ventana cartográfica de la variable.',
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsRendering(false);
        }
      }
    }, debounceMs);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    rasterImage,
    diagnostics,
    mapBounds,
    primaryStyle.visible,
    primaryStyle.bandIndex,
    compareEnabled,
    compareStyle.bandIndex,
  ]);

  // Recoloreo instantáneo en Canvas (< 5 ms) al cambiar rampa, clasificación o rango manual
  const primaryOverlay: RenderedRasterOverlay | null = useMemo(() => {
    if (!primaryStyle.visible || !primaryWindow) return null;
    try {
      return renderWindowToOverlay(primaryWindow, primaryStyle);
    } catch {
      return null;
    }
  }, [primaryWindow, primaryStyle]);

  const compareOverlay: RenderedRasterOverlay | null = useMemo(() => {
    if (!primaryStyle.visible || !compareEnabled || !compareWindow) return null;
    try {
      return renderWindowToOverlay(compareWindow, compareStyle);
    } catch {
      return null;
    }
  }, [compareWindow, compareStyle, primaryStyle.visible, compareEnabled]);

  const selectPrimaryBand = useCallback((bandIndex: number) => {
    const spec = BIOCLIM_VARIABLES[bandIndex];
    if (!spec) return;
    setPrimaryStyle((prev) => ({
      ...prev,
      bandIndex,
      visible: true,
      rampId: getDefaultRampForVariable(spec.code),
      manualMin: null,
      manualMax: null,
    }));
  }, []);

  const selectCompareBand = useCallback((bandIndex: number) => {
    const spec = BIOCLIM_VARIABLES[bandIndex];
    if (!spec) return;
    setCompareStyle((prev) => ({
      ...prev,
      bandIndex,
      visible: true,
      rampId: getDefaultRampForVariable(spec.code),
      manualMin: null,
      manualMax: null,
    }));
  }, []);

  const togglePrimaryVisibility = useCallback(() => {
    setPrimaryStyle((prev) => ({ ...prev, visible: !prev.visible }));
  }, []);

  const setPrimaryOpacity = useCallback((opacity: number) => {
    const clamped = Math.max(0, Math.min(1, opacity));
    setPrimaryStyle((prev) => ({ ...prev, opacity: clamped }));
  }, []);

  const setPrimaryRamp = useCallback((rampId: ColorRampId) => {
    setPrimaryStyle((prev) => ({ ...prev, rampId }));
  }, []);

  const setPrimaryClassification = useCallback((classification: ClassificationMode) => {
    setPrimaryStyle((prev) => ({ ...prev, classification }));
  }, []);

  const setPrimaryClassCount = useCallback((classCount: number) => {
    setPrimaryStyle((prev) => ({ ...prev, classCount }));
  }, []);

  const setPrimaryManualRange = useCallback((min: number | null, max: number | null) => {
    setPrimaryStyle((prev) => ({ ...prev, manualMin: min, manualMax: max }));
  }, []);

  const setCompareOpacity = useCallback((opacity: number) => {
    const clamped = Math.max(0, Math.min(1, opacity));
    setCompareStyle((prev) => ({ ...prev, opacity: clamped }));
  }, []);

  const setCompareRamp = useCallback((rampId: ColorRampId) => {
    setCompareStyle((prev) => ({ ...prev, rampId }));
  }, []);

  const setCompareClassification = useCallback((classification: ClassificationMode) => {
    setCompareStyle((prev) => ({ ...prev, classification }));
  }, []);

  const setCompareClassCount = useCallback((classCount: number) => {
    setCompareStyle((prev) => ({ ...prev, classCount }));
  }, []);

  const setCompareManualRange = useCallback((min: number | null, max: number | null) => {
    setCompareStyle((prev) => ({ ...prev, manualMin: min, manualMax: max }));
  }, []);

  const toggleCompareEnabled = useCallback(() => {
    setCompareEnabled((prev) => {
      const next = !prev;
      if (next) {
        setPrimaryStyle((p) => (p.visible ? p : { ...p, visible: true }));
        setCompareStyle((c) => {
          if (c.bandIndex === primaryStyle.bandIndex) {
            const fallbackBand = primaryStyle.bandIndex === 0 ? 11 : 0;
            const spec = BIOCLIM_VARIABLES[fallbackBand];
            return {
              ...c,
              bandIndex: fallbackBand,
              rampId: getDefaultRampForVariable(spec.code),
              manualMin: null,
              manualMax: null,
            };
          }
          return c;
        });
      }
      return next;
    });
  }, [primaryStyle.bandIndex]);

  const identifyAtPoint = useCallback(
    async (coords: Coordinates) => {
      if (!rasterImage || !diagnostics) {
        setIdentifyResult({
          status: 'error',
          coords,
          pixel: null,
          entries: [],
          errorMessage:
            'Cargue primero un archivo GeoTIFF de WorldClim 2.1 para identificar valores ráster.',
        });
        return;
      }

      identifySeqRef.current += 1;
      const seq = identifySeqRef.current;
      setIdentifyLoading(true);

      const bandsToRead =
        compareEnabled && compareStyle.bandIndex !== primaryStyle.bandIndex
          ? [primaryStyle.bandIndex, compareStyle.bandIndex]
          : [primaryStyle.bandIndex];

      try {
        const result = await identifyRasterValuesAtPoint(
          rasterImage,
          diagnostics,
          coords,
          bandsToRead,
        );
        if (identifySeqRef.current !== seq) return;
        setIdentifyResult(result);
      } catch (err: unknown) {
        if (identifySeqRef.current !== seq) return;
        setIdentifyResult({
          status: 'error',
          coords,
          pixel: null,
          entries: [],
          errorMessage:
            err instanceof Error
              ? err.message
              : 'No fue posible identificar el valor original del píxel.',
        });
      } finally {
        if (identifySeqRef.current === seq) {
          setIdentifyLoading(false);
        }
      }
    },
    [rasterImage, diagnostics, compareEnabled, primaryStyle.bandIndex, compareStyle.bandIndex],
  );

  const clearIdentifyResult = useCallback(() => {
    setIdentifyResult(null);
  }, []);

  return {
    primaryStyle,
    compareEnabled,
    compareStyle,
    swipePercent,
    setSwipePercent,
    primaryOverlay,
    compareOverlay,
    isRendering,
    renderError,
    identifyResult,
    identifyLoading,
    selectPrimaryBand,
    selectCompareBand,
    togglePrimaryVisibility,
    setPrimaryOpacity,
    setPrimaryRamp,
    setPrimaryClassification,
    setPrimaryClassCount,
    setPrimaryManualRange,
    toggleCompareEnabled,
    setCompareOpacity,
    setCompareRamp,
    setCompareClassification,
    setCompareClassCount,
    setCompareManualRange,
    identifyAtPoint,
    clearIdentifyResult,
  };
}
