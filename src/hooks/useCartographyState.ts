import { useCallback, useEffect, useRef, useState } from 'react';
import { MEXICO_INITIAL_VIEWPORT } from '../config/basemaps';
import { reverseGeocode } from '../services/geocodingService';
import type {
  BasemapId,
  Coordinates,
  LayerVisibilityState,
  LocalityInfo,
  MapToolMode,
  MapViewportState,
  MeasurementState,
  SelectedLocation,
  SelectionSource,
} from '../types/geo';
import { normalizeCoordinates } from '../utils/geodesy';

export interface MapNavigationCommand {
  id: number;
  center: Coordinates;
  zoom?: number;
  bounds?: [[number, number], [number, number]];
  maxZoom?: number;
}

export function useCartographyState() {
  const [basemap, setBasemap] = useState<BasemapId>('topographic');
  const [toolMode, setToolModeState] = useState<MapToolMode>('select');
  const [viewport, setViewport] = useState<MapViewportState>(MEXICO_INITIAL_VIEWPORT);
  const [cursorCoords, setCursorCoords] = useState<Coordinates | null>(null);
  const [selectedLocation, setSelectedLocation] = useState<SelectedLocation | null>(null);
  const [measurement, setMeasurement] = useState<MeasurementState>({
    type: null,
    vertices: [],
    isFinished: false,
  });
  const [layers, setLayers] = useState<LayerVisibilityState>({
    selectedPointMarker: true,
    measurementOverlay: true,
    bioclimPixelExtent: true,
    bioclimRasterCoverage: false,
    comparisonLocalities: true,
  });
  const [navigationCommand, setNavigationCommand] = useState<MapNavigationCommand | null>(null);

  const navSeqRef = useRef(0);
  const reverseAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      reverseAbortRef.current?.abort();
    };
  }, []);

  const issueNavigation = useCallback(
    (payload: Omit<MapNavigationCommand, 'id'>) => {
      navSeqRef.current += 1;
      setNavigationCommand({
        id: navSeqRef.current,
        ...payload,
      });
    },
    [],
  );

  const resetToMexico = useCallback(() => {
    issueNavigation({
      center: MEXICO_INITIAL_VIEWPORT.center,
      zoom: MEXICO_INITIAL_VIEWPORT.zoom,
    });
  }, [issueNavigation]);

  const selectPoint = useCallback(
    (
      rawCoords: Coordinates,
      source: SelectionSource,
      options?: {
        preloadedLocality?: LocalityInfo | null;
        flyToPoint?: boolean;
        targetZoom?: number;
        bounds?: [[number, number], [number, number]];
      },
    ) => {
      const normalized = normalizeCoordinates(rawCoords);

      reverseAbortRef.current?.abort();
      reverseAbortRef.current = null;

      // Garantizar visibilidad del marcador al seleccionar un punto nuevo
      setLayers((prev) => (prev.selectedPointMarker ? prev : { ...prev, selectedPointMarker: true }));

      if (options?.flyToPoint) {
        if (options.bounds) {
          issueNavigation({ center: normalized, bounds: options.bounds });
        } else {
          issueNavigation({
            center: normalized,
            zoom: options.targetZoom ?? Math.max(viewport.zoom, 10),
          });
        }
      }

      const timestamp = new Date().toISOString();

      if (options?.preloadedLocality) {
        setSelectedLocation({
          coordinates: normalized,
          source,
          selectedAt: timestamp,
          locality: options.preloadedLocality,
          localityStatus: 'loaded',
        });
        return;
      }

      setSelectedLocation({
        coordinates: normalized,
        source,
        selectedAt: timestamp,
        locality: null,
        localityStatus: 'loading',
      });

      const controller = new AbortController();
      reverseAbortRef.current = controller;

      reverseGeocode(normalized, controller.signal)
        .then((locality) => {
          if (controller.signal.aborted) return;
          setSelectedLocation((current) => {
            if (
              !current ||
              current.coordinates.lat !== normalized.lat ||
              current.coordinates.lng !== normalized.lng
            ) {
              return current;
            }
            return {
              ...current,
              locality,
              localityStatus: locality ? 'loaded' : 'not-found',
              localityError: undefined,
            };
          });
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          const message =
            err instanceof Error
              ? err.message
              : 'No se pudo obtener la referencia toponímica.';
          setSelectedLocation((current) => {
            if (
              !current ||
              current.coordinates.lat !== normalized.lat ||
              current.coordinates.lng !== normalized.lng
            ) {
              return current;
            }
            return {
              ...current,
              locality: null,
              localityStatus: 'error',
              localityError: message,
            };
          });
        });
    },
    [issueNavigation, viewport.zoom],
  );

  const clearSelectedLocation = useCallback(() => {
    reverseAbortRef.current?.abort();
    reverseAbortRef.current = null;
    setSelectedLocation(null);
  }, []);

  const setToolMode = useCallback((mode: MapToolMode) => {
    setToolModeState(mode);
    if (mode === 'measure-distance') {
      setLayers((prev) => (prev.measurementOverlay ? prev : { ...prev, measurementOverlay: true }));
      setMeasurement((prev) =>
        prev.type === 'distance' ? prev : { type: 'distance', vertices: [], isFinished: false },
      );
    } else if (mode === 'measure-area') {
      setLayers((prev) => (prev.measurementOverlay ? prev : { ...prev, measurementOverlay: true }));
      setMeasurement((prev) =>
        prev.type === 'area' ? prev : { type: 'area', vertices: [], isFinished: false },
      );
    }
  }, []);

  const addMeasurementVertex = useCallback((rawCoords: Coordinates) => {
    const normalized = normalizeCoordinates(rawCoords);
    setMeasurement((prev) => {
      if (!prev.type) return prev;
      if (prev.isFinished) {
        return {
          type: prev.type,
          vertices: [normalized],
          isFinished: false,
        };
      }
      const last = prev.vertices[prev.vertices.length - 1];
      if (
        last &&
        Math.abs(last.lat - normalized.lat) < 1e-5 &&
        Math.abs(last.lng - normalized.lng) < 1e-5
      ) {
        return prev;
      }
      return {
        ...prev,
        vertices: [...prev.vertices, normalized],
      };
    });
  }, []);

  const undoMeasurementVertex = useCallback(() => {
    setMeasurement((prev) => {
      if (prev.vertices.length === 0) return prev;
      return {
        ...prev,
        vertices: prev.vertices.slice(0, -1),
        isFinished: false,
      };
    });
  }, []);

  const finishMeasurement = useCallback(() => {
    setMeasurement((prev) => {
      const minVertices = prev.type === 'area' ? 3 : 2;
      if (prev.vertices.length < minVertices) return prev;
      return {
        ...prev,
        isFinished: true,
      };
    });
  }, []);

  const clearMeasurement = useCallback(() => {
    setMeasurement((prev) => ({
      type: toolMode === 'measure-distance' ? 'distance' : toolMode === 'measure-area' ? 'area' : null,
      vertices: [],
      isFinished: false,
    }));
  }, [toolMode]);

  const toggleLayerVisibility = useCallback((layer: keyof LayerVisibilityState) => {
    setLayers((prev) => ({
      ...prev,
      [layer]: !prev[layer],
    }));
  }, []);

  const centerOnSelectedPoint = useCallback(() => {
    if (!selectedLocation) return;
    issueNavigation({
      center: selectedLocation.coordinates,
      zoom: Math.max(viewport.zoom, 11),
    });
  }, [issueNavigation, selectedLocation, viewport.zoom]);

  const focusBounds = useCallback(
    (bounds: [[number, number], [number, number]], maxZoom = 15) => {
      const center: Coordinates = {
        lat: (bounds[0][0] + bounds[1][0]) / 2,
        lng: (bounds[0][1] + bounds[1][1]) / 2,
      };
      issueNavigation({
        center,
        bounds,
        maxZoom,
      });
    },
    [issueNavigation],
  );

  return {
    basemap,
    setBasemap,
    toolMode,
    setToolMode,
    viewport,
    setViewport,
    cursorCoords,
    setCursorCoords,
    selectedLocation,
    selectPoint,
    clearSelectedLocation,
    centerOnSelectedPoint,
    focusBounds,
    measurement,
    addMeasurementVertex,
    undoMeasurementVertex,
    finishMeasurement,
    clearMeasurement,
    layers,
    toggleLayerVisibility,
    navigationCommand,
    resetToMexico,
  };
}
