import { type KeyboardEvent, type PointerEvent, useCallback, useEffect, useRef } from 'react';
import L from 'leaflet';
import {
  Compass,
  GripVertical,
  Minus,
  PanelLeftOpen,
  PanelRightOpen,
  Plus,
} from 'lucide-react';
import { BASEMAP_CONFIGS, MEXICO_INITIAL_VIEWPORT } from '../../config/basemaps';
import type { MapNavigationCommand } from '../../hooks/useCartographyState';
import type { MapGeographicBounds } from '../../hooks/useRasterVisualization';
import type { PixelGeometry, RasterSourceDiagnostics } from '../../types/bioclima';
import type { BioclimLocalityRecord } from '../../types/comparison';
import type {
  BasemapId,
  Coordinates,
  LayerVisibilityState,
  MapToolMode,
  MapViewportState,
  MeasurementState,
  SelectedLocation,
} from '../../types/geo';
import type {
  RasterIdentifyResult,
  RasterLayerStyle,
  RenderedRasterOverlay,
} from '../../types/visualization';
import {
  computePolygonMetrics,
  computePolylineMetrics,
  formatAreaPrimary,
  formatDecimalCoord,
  formatDistance,
  normalizeCoordinates,
} from '../../utils/geodesy';
import { DynamicRasterLegend } from './DynamicRasterLegend';
import { MapIdentifyPopover } from './MapIdentifyPopover';

interface MapViewportProps {
  basemap: BasemapId;
  toolMode: MapToolMode;
  selectedLocation: SelectedLocation | null;
  measurement: MeasurementState;
  layers: LayerVisibilityState;
  bioclimPixel: PixelGeometry | null;
  rasterBbox: [number, number, number, number] | null;
  bioclimDiagnostics: RasterSourceDiagnostics | null;
  primaryRasterStyle: RasterLayerStyle;
  primaryRasterOverlay: RenderedRasterOverlay | null;
  compareEnabled: boolean;
  compareRasterStyle: RasterLayerStyle;
  compareRasterOverlay: RenderedRasterOverlay | null;
  swipePercent: number;
  identifyLoading: boolean;
  identifyResult: RasterIdentifyResult | null;
  comparisonLocalities: BioclimLocalityRecord[];
  cursorCoords: Coordinates | null;
  viewport: MapViewportState;
  navigationCommand: MapNavigationCommand | null;
  leftPanelOpen: boolean;
  rightPanelOpen: boolean;
  onToggleLeftPanel: () => void;
  onToggleRightPanel: () => void;
  onViewportChange: (viewport: MapViewportState) => void;
  onBoundsChange: (bounds: MapGeographicBounds) => void;
  onCursorMove: (coords: Coordinates | null) => void;
  onMapSelectPoint: (coords: Coordinates) => void;
  onAddLocalityClick: (coords: Coordinates) => void;
  onIdentifyPoint: (coords: Coordinates) => void;
  onClearIdentify: () => void;
  onMarkerDragEnd: (coords: Coordinates) => void;
  onAddMeasurementVertex: (coords: Coordinates) => void;
  onFinishMeasurement: () => void;
  onResetMexico: () => void;
  onSwipePercentChange: (percent: number) => void;
}

function createSelectedMarkerIcon(): L.DivIcon {
  return L.divIcon({
    className: 'bioclima-selected-marker',
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    html: `
      <div style="width:34px;height:34px;display:flex;align-items:center;justify-content:center;">
        <svg width="34" height="34" viewBox="0 0 34 34" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <circle cx="17" cy="17" r="14" fill="#0F766E" fill-opacity="0.18" stroke="#0F766E" stroke-width="1.5"/>
          <line x1="17" y1="2" x2="17" y2="9" stroke="#0F172A" stroke-width="2" stroke-linecap="round"/>
          <line x1="17" y1="25" x2="17" y2="32" stroke="#0F172A" stroke-width="2" stroke-linecap="round"/>
          <line x1="2" y1="17" x2="9" y2="17" stroke="#0F172A" stroke-width="2" stroke-linecap="round"/>
          <line x1="25" y1="17" x2="32" y2="17" stroke="#0F172A" stroke-width="2" stroke-linecap="round"/>
          <circle cx="17" cy="17" r="5" fill="#0D9488" stroke="#FFFFFF" stroke-width="2.2"/>
        </svg>
      </div>
    `,
  });
}

function createLocalityPinIcon(code: string, color: string): L.DivIcon {
  const safeCode = code.replace(/[<>&"']/g, '');
  return L.divIcon({
    className: 'bioclima-locality-pin',
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    html: `
      <div style="width:28px;height:28px;border-radius:9999px;background:${color};border:2px solid #FFFFFF;box-shadow:0 2px 6px rgba(15,23,42,0.45);display:flex;align-items:center;justify-content:center;color:#FFFFFF;font-family:'IBM Plex Mono',monospace;font-size:10px;font-weight:700;letter-spacing:-0.02em;">
        ${safeCode}
      </div>
    `,
  });
}

export function MapViewport({
  basemap,
  toolMode,
  selectedLocation,
  measurement,
  layers,
  bioclimPixel,
  rasterBbox,
  bioclimDiagnostics,
  primaryRasterStyle,
  primaryRasterOverlay,
  compareEnabled,
  compareRasterStyle,
  compareRasterOverlay,
  swipePercent,
  identifyLoading,
  identifyResult,
  comparisonLocalities,
  cursorCoords,
  viewport,
  navigationCommand,
  leftPanelOpen,
  rightPanelOpen,
  onToggleLeftPanel,
  onToggleRightPanel,
  onViewportChange,
  onBoundsChange,
  onCursorMove,
  onMapSelectPoint,
  onAddLocalityClick,
  onIdentifyPoint,
  onClearIdentify,
  onMarkerDragEnd,
  onAddMeasurementVertex,
  onFinishMeasurement,
  onResetMexico,
  onSwipePercentChange,
}: MapViewportProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const primaryOverlayRef = useRef<L.ImageOverlay | null>(null);
  const compareOverlayRef = useRef<L.ImageOverlay | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const measurementLayerRef = useRef<L.LayerGroup | null>(null);
  const previewLayerRef = useRef<L.LayerGroup | null>(null);
  const pixelExtentLayerRef = useRef<L.LayerGroup | null>(null);
  const rasterCoverageLayerRef = useRef<L.LayerGroup | null>(null);
  const identifyPixelLayerRef = useRef<L.LayerGroup | null>(null);
  const localitiesLayerRef = useRef<L.LayerGroup | null>(null);

  const isDraggingSwipeRef = useRef(false);
  const swipePercentRef = useRef(swipePercent);
  const compareActiveRef = useRef(false);

  const isComparisonVisible = Boolean(
    compareEnabled &&
      primaryRasterStyle.visible &&
      primaryRasterOverlay &&
      compareRasterOverlay,
  );
  swipePercentRef.current = swipePercent;
  compareActiveRef.current = isComparisonVisible;

  // Referencias estables para los listeners de Leaflet
  const toolModeRef = useRef(toolMode);
  const measurementRef = useRef(measurement);
  const callbacksRef = useRef({
    onViewportChange,
    onBoundsChange,
    onCursorMove,
    onMapSelectPoint,
    onAddLocalityClick,
    onIdentifyPoint,
    onMarkerDragEnd,
    onAddMeasurementVertex,
    onFinishMeasurement,
  });

  toolModeRef.current = toolMode;
  measurementRef.current = measurement;
  callbacksRef.current = {
    onViewportChange,
    onBoundsChange,
    onCursorMove,
    onMapSelectPoint,
    onAddLocalityClick,
    onIdentifyPoint,
    onMarkerDragEnd,
    onAddMeasurementVertex,
    onFinishMeasurement,
  };

  // Sincronización exacta del recorte visual para el deslizador de comparación
  const applySwipeClip = useCallback(() => {
    const container = containerRef.current;
    const primaryEl = primaryOverlayRef.current?.getElement();
    const compareEl = compareOverlayRef.current?.getElement();

    if (!container || !compareActiveRef.current) {
      if (primaryEl) primaryEl.style.clipPath = '';
      if (compareEl) compareEl.style.clipPath = '';
      return;
    }

    const containerRect = container.getBoundingClientRect();
    const splitScreenX = containerRect.left + (swipePercentRef.current / 100) * containerRect.width;

    if (primaryEl) {
      const rect = primaryEl.getBoundingClientRect();
      if (rect.width > 0) {
        const rightInset = Math.max(0, Math.min(rect.width, rect.right - splitScreenX));
        primaryEl.style.clipPath = `inset(0px ${rightInset.toFixed(1)}px 0px 0px)`;
      }
    }

    if (compareEl) {
      const rect = compareEl.getBoundingClientRect();
      if (rect.width > 0) {
        const leftInset = Math.max(0, Math.min(rect.width, splitScreenX - rect.left));
        compareEl.style.clipPath = `inset(0px 0px 0px ${leftInset.toFixed(1)}px)`;
      }
    }
  }, []);

  const applySwipeClipRef = useRef(applySwipeClip);
  applySwipeClipRef.current = applySwipeClip;

  // Inicialización del mapa Leaflet
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [MEXICO_INITIAL_VIEWPORT.center.lat, MEXICO_INITIAL_VIEWPORT.center.lng],
      zoom: MEXICO_INITIAL_VIEWPORT.zoom,
      minZoom: 2,
      maxZoom: 19,
      zoomControl: false,
      attributionControl: true,
      worldCopyJump: true,
    });

    // Paneles personalizados para capas ráster bioclimáticas (encima de mapa base, debajo de vectores)
    const primaryPane = map.createPane('bioclimaRasterPrimaryPane');
    primaryPane.style.zIndex = '350';
    primaryPane.style.pointerEvents = 'none';

    const comparePane = map.createPane('bioclimaRasterComparePane');
    comparePane.style.zIndex = '351';
    comparePane.style.pointerEvents = 'none';

    map.attributionControl.setPrefix(
      '<a href="https://leafletjs.com" target="_blank" rel="noopener noreferrer">Leaflet</a>',
    );

    L.control
      .scale({
        metric: true,
        imperial: false,
        position: 'bottomleft',
        maxWidth: 160,
      })
      .addTo(map);

    rasterCoverageLayerRef.current = L.layerGroup().addTo(map);
    pixelExtentLayerRef.current = L.layerGroup().addTo(map);
    identifyPixelLayerRef.current = L.layerGroup().addTo(map);
    measurementLayerRef.current = L.layerGroup().addTo(map);
    previewLayerRef.current = L.layerGroup().addTo(map);
    localitiesLayerRef.current = L.layerGroup().addTo(map);

    const emitViewportAndBounds = () => {
      const center = map.getCenter();
      callbacksRef.current.onViewportChange({
        center: normalizeCoordinates({ lat: center.lat, lng: center.lng }),
        zoom: map.getZoom(),
      });

      const b = map.getBounds();
      callbacksRef.current.onBoundsChange({
        south: b.getSouth(),
        west: b.getWest(),
        north: b.getNorth(),
        east: b.getEast(),
      });
    };

    const handleMove = () => {
      applySwipeClipRef.current();
    };

    const handleMoveEnd = () => {
      emitViewportAndBounds();
      applySwipeClipRef.current();
    };

    const handleMouseMove = (event: L.LeafletMouseEvent) => {
      const coords = normalizeCoordinates({
        lat: event.latlng.lat,
        lng: event.latlng.lng,
      });
      callbacksRef.current.onCursorMove(coords);

      // Línea guía interactiva durante medición activa
      const previewGroup = previewLayerRef.current;
      const activeMeasurement = measurementRef.current;
      const currentMode = toolModeRef.current;

      if (!previewGroup) return;
      previewGroup.clearLayers();

      if (
        (currentMode === 'measure-distance' || currentMode === 'measure-area') &&
        !activeMeasurement.isFinished &&
        activeMeasurement.vertices.length > 0
      ) {
        const lastVertex = activeMeasurement.vertices[activeMeasurement.vertices.length - 1];
        const previewPath: L.LatLngExpression[] = [
          [lastVertex.lat, lastVertex.lng],
          [coords.lat, coords.lng],
        ];
        if (currentMode === 'measure-area' && activeMeasurement.vertices.length >= 2) {
          const firstVertex = activeMeasurement.vertices[0];
          previewPath.push([firstVertex.lat, firstVertex.lng]);
        }

        L.polyline(previewPath, {
          color: '#0D9488',
          weight: 2,
          dashArray: '5 6',
          opacity: 0.75,
          interactive: false,
        }).addTo(previewGroup);
      }
    };

    const handleMouseOut = () => {
      callbacksRef.current.onCursorMove(null);
      previewLayerRef.current?.clearLayers();
    };

    const handleClick = (event: L.LeafletMouseEvent) => {
      const coords = normalizeCoordinates({
        lat: event.latlng.lat,
        lng: event.latlng.lng,
      });
      const currentMode = toolModeRef.current;

      if (currentMode === 'select') {
        callbacksRef.current.onMapSelectPoint(coords);
      } else if (currentMode === 'add-locality') {
        callbacksRef.current.onAddLocalityClick(coords);
      } else if (currentMode === 'identify') {
        callbacksRef.current.onIdentifyPoint(coords);
      } else if (currentMode === 'measure-distance' || currentMode === 'measure-area') {
        callbacksRef.current.onAddMeasurementVertex(coords);
      }
    };

    const handleDoubleClick = (event: L.LeafletMouseEvent) => {
      const currentMode = toolModeRef.current;
      if (currentMode === 'measure-distance' || currentMode === 'measure-area') {
        L.DomEvent.stop(event);
        callbacksRef.current.onFinishMeasurement();
      }
    };

    map.on('move', handleMove);
    map.on('zoom', handleMove);
    map.on('moveend', handleMoveEnd);
    map.on('zoomend', handleMoveEnd);
    map.on('mousemove', handleMouseMove);
    map.on('mouseout', handleMouseOut);
    map.on('click', handleClick);
    map.on('dblclick', handleDoubleClick);

    mapRef.current = map;

    // Reportar límites iniciales tras el primer layout
    emitViewportAndBounds();

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
      applySwipeClipRef.current();
    });
    resizeObserver.observe(el);

    return () => {
      resizeObserver.disconnect();
      map.off('move', handleMove);
      map.off('zoom', handleMove);
      map.off('moveend', handleMoveEnd);
      map.off('zoomend', handleMoveEnd);
      map.off('mousemove', handleMouseMove);
      map.off('mouseout', handleMouseOut);
      map.off('click', handleClick);
      map.off('dblclick', handleDoubleClick);
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      primaryOverlayRef.current = null;
      compareOverlayRef.current = null;
      markerRef.current = null;
      measurementLayerRef.current = null;
      previewLayerRef.current = null;
      pixelExtentLayerRef.current = null;
      rasterCoverageLayerRef.current = null;
      identifyPixelLayerRef.current = null;
      localitiesLayerRef.current = null;
    };
  }, []);

  // Gestión del mapa base activo
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const config = BASEMAP_CONFIGS[basemap];
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }

    const nextLayer = L.tileLayer(config.url, {
      attribution: config.attribution,
      maxZoom: config.maxZoom,
      ...(config.subdomains ? { subdomains: config.subdomains } : {}),
    });

    nextLayer.addTo(map);
    nextLayer.bringToBack();
    tileLayerRef.current = nextLayer;
  }, [basemap]);

  // Renderización de la capa bioclimática principal (ventana geográfica)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!primaryRasterStyle.visible || !primaryRasterOverlay) {
      if (primaryOverlayRef.current) {
        map.removeLayer(primaryOverlayRef.current);
        primaryOverlayRef.current = null;
      }
      return;
    }

    if (primaryOverlayRef.current) {
      primaryOverlayRef.current.setUrl(primaryRasterOverlay.dataUrl);
      primaryOverlayRef.current.setBounds(L.latLngBounds(primaryRasterOverlay.bounds));
      primaryOverlayRef.current.setOpacity(primaryRasterStyle.opacity);
    } else {
      const overlay = L.imageOverlay(primaryRasterOverlay.dataUrl, primaryRasterOverlay.bounds, {
        opacity: primaryRasterStyle.opacity,
        interactive: false,
        pane: 'bioclimaRasterPrimaryPane',
        className: 'bioclima-raster-overlay',
      });
      overlay.addTo(map);
      primaryOverlayRef.current = overlay;
    }

    applySwipeClip();
  }, [primaryRasterOverlay, primaryRasterStyle.visible, primaryRasterStyle.opacity, applySwipeClip]);

  // Renderización de la capa de comparación derecha
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!isComparisonVisible || !compareRasterOverlay) {
      if (compareOverlayRef.current) {
        map.removeLayer(compareOverlayRef.current);
        compareOverlayRef.current = null;
      }
      applySwipeClip();
      return;
    }

    if (compareOverlayRef.current) {
      compareOverlayRef.current.setUrl(compareRasterOverlay.dataUrl);
      compareOverlayRef.current.setBounds(L.latLngBounds(compareRasterOverlay.bounds));
      compareOverlayRef.current.setOpacity(compareRasterStyle.opacity);
    } else {
      const overlay = L.imageOverlay(compareRasterOverlay.dataUrl, compareRasterOverlay.bounds, {
        opacity: compareRasterStyle.opacity,
        interactive: false,
        pane: 'bioclimaRasterComparePane',
        className: 'bioclima-raster-overlay',
      });
      overlay.addTo(map);
      compareOverlayRef.current = overlay;
    }

    applySwipeClip();
  }, [isComparisonVisible, compareRasterOverlay, compareRasterStyle.opacity, applySwipeClip]);

  // Reaplicar recorte cuando cambia la posición del deslizador
  useEffect(() => {
    applySwipeClip();
  }, [swipePercent, isComparisonVisible, applySwipeClip]);

  // Control de cursor y doble clic según herramienta activa
  useEffect(() => {
    const map = mapRef.current;
    const container = containerRef.current;
    if (!map || !container) return;

    const isMeasuring = toolMode === 'measure-distance' || toolMode === 'measure-area';
    if (isMeasuring) {
      map.doubleClickZoom.disable();
      container.classList.add('bioclima-cursor-crosshair');
    } else {
      map.doubleClickZoom.enable();
      container.classList.add('bioclima-cursor-crosshair');
      previewLayerRef.current?.clearLayers();
    }
  }, [toolMode]);

  // Sincronización del marcador del punto seleccionado
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!selectedLocation || !layers.selectedPointMarker) {
      if (markerRef.current) {
        map.removeLayer(markerRef.current);
        markerRef.current = null;
      }
      return;
    }

    const { lat, lng } = selectedLocation.coordinates;

    if (!markerRef.current) {
      const marker = L.marker([lat, lng], {
        icon: createSelectedMarkerIcon(),
        draggable: true,
        title: 'Punto seleccionado (arrastrable)',
        keyboard: true,
      });

      marker.on('dragend', () => {
        const position = marker.getLatLng();
        callbacksRef.current.onMarkerDragEnd(
          normalizeCoordinates({ lat: position.lat, lng: position.lng }),
        );
      });

      marker.addTo(map);
      markerRef.current = marker;
    } else {
      markerRef.current.setLatLng([lat, lng]);
    }
  }, [selectedLocation, layers.selectedPointMarker]);

  // Renderizado de geometrías de medición (distancias y superficies)
  useEffect(() => {
    const layerGroup = measurementLayerRef.current;
    const previewGroup = previewLayerRef.current;
    if (!layerGroup) return;

    layerGroup.clearLayers();
    if (!layers.measurementOverlay || !measurement.type || measurement.vertices.length === 0) {
      previewGroup?.clearLayers();
      return;
    }

    if (measurement.isFinished) {
      previewGroup?.clearLayers();
    }

    const latLngs: L.LatLngExpression[] = measurement.vertices.map((v) => [v.lat, v.lng]);

    if (measurement.type === 'distance' && latLngs.length >= 2) {
      L.polyline(latLngs, {
        color: '#0D9488',
        weight: 3,
        opacity: 0.95,
      }).addTo(layerGroup);

      const { totalMeters } = computePolylineMetrics(measurement.vertices);
      const formatted = formatDistance(totalMeters);
      const last = measurement.vertices[measurement.vertices.length - 1];

      L.tooltip({
        permanent: true,
        direction: 'top',
        offset: [0, -10],
        className: 'bioclima-measure-tooltip',
      })
        .setLatLng([last.lat, last.lng])
        .setContent(`${formatted.value} ${formatted.unit}`)
        .addTo(layerGroup);
    }

    if (measurement.type === 'area') {
      if (latLngs.length >= 3) {
        const polygon = L.polygon(latLngs, {
          color: '#0D9488',
          weight: 2.5,
          fillColor: '#14B8A6',
          fillOpacity: 0.2,
        }).addTo(layerGroup);

        const metrics = computePolygonMetrics(measurement.vertices);
        const formatted = formatAreaPrimary(metrics.areaSqMeters);
        const center = polygon.getBounds().getCenter();

        L.tooltip({
          permanent: true,
          direction: 'center',
          className: 'bioclima-measure-tooltip',
        })
          .setLatLng(center)
          .setContent(`${formatted.value} ${formatted.unit}`)
          .addTo(layerGroup);
      } else if (latLngs.length === 2) {
        L.polyline(latLngs, {
          color: '#0D9488',
          weight: 2.5,
          opacity: 0.9,
        }).addTo(layerGroup);
      }
    }

    measurement.vertices.forEach((vertex, index) => {
      L.circleMarker([vertex.lat, vertex.lng], {
        radius: index === 0 ? 5.5 : 4.5,
        color: '#FFFFFF',
        weight: 2,
        fillColor: index === 0 ? '#0F766E' : '#14B8A6',
        fillOpacity: 1,
      }).addTo(layerGroup);
    });
  }, [measurement, layers.measurementOverlay]);

  // Renderizado de la extensión geográfica del píxel bioclimático consultado
  useEffect(() => {
    const layerGroup = pixelExtentLayerRef.current;
    if (!layerGroup) return;

    layerGroup.clearLayers();
    if (!layers.bioclimPixelExtent || !bioclimPixel) {
      return;
    }

    L.rectangle(bioclimPixel.bounds, {
      color: '#D97706',
      weight: 2,
      fillColor: '#F59E0B',
      fillOpacity: 0.16,
      interactive: false,
    }).addTo(layerGroup);

    L.circleMarker([bioclimPixel.center.lat, bioclimPixel.center.lng], {
      radius: 3.5,
      color: '#FFFFFF',
      weight: 1.5,
      fillColor: '#D97706',
      fillOpacity: 1,
      interactive: false,
    }).addTo(layerGroup);
  }, [bioclimPixel, layers.bioclimPixelExtent]);

  // Renderizado del píxel identificado mediante la herramienta de identificación
  useEffect(() => {
    const layerGroup = identifyPixelLayerRef.current;
    if (!layerGroup) return;

    layerGroup.clearLayers();
    if (!identifyResult?.pixel) return;

    L.rectangle(identifyResult.pixel.bounds, {
      color: '#0F172A',
      weight: 2,
      dashArray: '4 3',
      fillColor: '#FFFFFF',
      fillOpacity: 0.18,
      interactive: false,
    }).addTo(layerGroup);

    L.circleMarker([identifyResult.pixel.center.lat, identifyResult.pixel.center.lng], {
      radius: 4,
      color: '#0F172A',
      weight: 2,
      fillColor: '#FFFFFF',
      fillOpacity: 1,
      interactive: false,
    }).addTo(layerGroup);
  }, [identifyResult]);

  // Renderizado opcional de la cobertura geográfica del GeoTIFF cargado
  useEffect(() => {
    const layerGroup = rasterCoverageLayerRef.current;
    if (!layerGroup) return;

    layerGroup.clearLayers();
    if (!layers.bioclimRasterCoverage || !rasterBbox) {
      return;
    }

    const [minLng, minLat, maxLng, maxLat] = rasterBbox;
    L.rectangle(
      [
        [minLat, minLng],
        [maxLat, maxLng],
      ],
      {
        color: '#0F766E',
        weight: 1.5,
        dashArray: '6 5',
        fillColor: '#0F766E',
        fillOpacity: 0.04,
        interactive: false,
      },
    ).addTo(layerGroup);
  }, [rasterBbox, layers.bioclimRasterCoverage]);

  // Renderizado de marcadores de localidades en comparación
  useEffect(() => {
    const layerGroup = localitiesLayerRef.current;
    if (!layerGroup) return;

    layerGroup.clearLayers();
    if (!layers.comparisonLocalities || comparisonLocalities.length === 0) {
      return;
    }

    for (const loc of comparisonLocalities) {
      const marker = L.marker([loc.coordinates.lat, loc.coordinates.lng], {
        icon: createLocalityPinIcon(loc.code, loc.markerColor),
        title: `${loc.code} — ${loc.name}`,
      });
      marker.bindTooltip(`${loc.code} · ${loc.name}`, {
        direction: 'top',
        offset: [0, -14],
        className: 'bioclima-measure-tooltip',
      });
      marker.addTo(layerGroup);
    }
  }, [comparisonLocalities, layers.comparisonLocalities]);

  // Navegación programática del mapa
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !navigationCommand) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (navigationCommand.bounds) {
      map.fitBounds(navigationCommand.bounds, {
        padding: [48, 48],
        maxZoom: navigationCommand.maxZoom ?? 14,
        animate: !prefersReducedMotion,
      });
    } else {
      const targetZoom = navigationCommand.zoom ?? map.getZoom();
      if (prefersReducedMotion) {
        map.setView([navigationCommand.center.lat, navigationCommand.center.lng], targetZoom, {
          animate: false,
        });
      } else {
        map.flyTo([navigationCommand.center.lat, navigationCommand.center.lng], targetZoom, {
          duration: 0.65,
        });
      }
    }
  }, [navigationCommand]);

  // Manejo interactivo del deslizador cartográfico (ratón, táctil y teclado)
  const updateSwipeFromClientX = useCallback(
    (clientX: number) => {
      const container = containerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((clientX - rect.left) / rect.width) * 100;
      const clamped = Math.max(5, Math.min(95, pct));
      onSwipePercentChange(clamped);
    },
    [onSwipePercentChange],
  );

  const handleSwipePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    isDraggingSwipeRef.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    updateSwipeFromClientX(event.clientX);
  };

  const handleSwipePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    if (!isDraggingSwipeRef.current) return;
    event.stopPropagation();
    updateSwipeFromClientX(event.clientX);
  };

  const handleSwipePointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    if (!isDraggingSwipeRef.current) return;
    event.stopPropagation();
    isDraggingSwipeRef.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const handleSwipeKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      onSwipePercentChange(Math.max(5, swipePercent - 5));
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      onSwipePercentChange(Math.min(95, swipePercent + 5));
    }
  };

  const handleZoomIn = () => {
    mapRef.current?.zoomIn();
  };

  const handleZoomOut = () => {
    mapRef.current?.zoomOut();
  };

  const activeInstruction =
    toolMode === 'add-locality'
      ? 'Modo colección múltiple: haga clic sobre el mapa para agregar localidades con BIO1–BIO19.'
      : toolMode === 'identify'
        ? 'Modo identificación: haga clic en cualquier punto del mapa para leer el valor original del píxel.'
        : toolMode === 'measure-distance'
          ? measurement.isFinished
            ? 'Medición de distancia finalizada. Haga clic en el mapa para iniciar un nuevo trazo.'
            : 'Haga clic en el mapa para agregar vértices. Doble clic para finalizar la distancia.'
          : toolMode === 'measure-area'
            ? measurement.isFinished
              ? 'Polígono finalizado. Haga clic en el mapa para delimitar una nueva superficie.'
              : 'Haga clic en al menos 3 puntos para delimitar la superficie. Doble clic para cerrar.'
            : null;

  return (
    <section
      aria-label="Mapa cartográfico interactivo"
      className="relative flex-1 min-w-0 h-full bg-slate-200 dark:bg-[#0D1520] overflow-hidden"
    >
      <div
        ref={containerRef}
        className="w-full h-full z-0"
        data-testid="bioclima-map-canvas"
      />

      {/* Deslizador vertical de comparación entre dos variables bioclimáticas */}
      {isComparisonVisible && primaryRasterOverlay && compareRasterOverlay && (
        <div
          aria-hidden="false"
          className="absolute inset-0 z-[390] pointer-events-none select-none"
        >
          {/* Etiquetas discretas izquierda / derecha */}
          <div
            className="absolute top-3 flex items-center gap-2 text-[11px] font-mono"
            style={{
              left: `calc(${swipePercent}% - 8px)`,
              transform: 'translateX(-100%)',
            }}
          >
            <span className="px-2 py-1 bg-slate-900/90 text-slate-50 border border-slate-700 rounded">
              {primaryRasterOverlay.spec.code}
            </span>
          </div>
          <div
            className="absolute top-3 flex items-center gap-2 text-[11px] font-mono"
            style={{
              left: `calc(${swipePercent}% + 8px)`,
            }}
          >
            <span className="px-2 py-1 bg-slate-900/90 text-slate-50 border border-slate-700 rounded">
              {compareRasterOverlay.spec.code}
            </span>
          </div>

          {/* Línea divisoria vertical */}
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-slate-900/90 dark:bg-white/90 shadow-xs"
            style={{ left: `${swipePercent}%`, transform: 'translateX(-50%)' }}
          />

          {/* Control deslizable accesible */}
          <button
            type="button"
            role="slider"
            aria-label="Deslizador de comparación entre variables bioclimáticas"
            aria-valuemin={5}
            aria-valuemax={95}
            aria-valuenow={Math.round(swipePercent)}
            onPointerDown={handleSwipePointerDown}
            onPointerMove={handleSwipePointerMove}
            onPointerUp={handleSwipePointerUp}
            onPointerCancel={handleSwipePointerUp}
            onKeyDown={handleSwipeKeyDown}
            style={{ left: `${swipePercent}%`, top: '50%', transform: 'translate(-50%, -50%)' }}
            className="absolute pointer-events-auto w-9 h-12 flex items-center justify-center bg-white dark:bg-[#111822] text-slate-800 dark:text-slate-100 border border-slate-400 dark:border-slate-500 rounded-md shadow-md cursor-ew-resize hover:bg-slate-50 dark:hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 touch-none"
          >
            <GripVertical className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Botón flotante para reabrir panel izquierdo cuando está plegado */}
      {!leftPanelOpen && (
        <div className="absolute top-3 left-3 z-[400]">
          <button
            type="button"
            onClick={onToggleLeftPanel}
            title="Expandir panel de herramientas y capas"
            aria-label="Expandir panel de herramientas y capas"
            className="flex items-center gap-2 h-10 px-3 bg-white/95 dark:bg-[#111822]/95 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 whitespace-nowrap"
          >
            <PanelLeftOpen className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
            <span>Herramientas</span>
          </button>
        </div>
      )}

      {/* Aviso discreto de herramienta activa */}
      {activeInstruction && !isComparisonVisible && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-[400] max-w-[min(90%,520px)] pointer-events-none">
          <div className="px-3.5 py-2 bg-slate-900/90 dark:bg-[#0B1117]/95 text-slate-50 border border-slate-700/80 rounded-md text-xs leading-snug text-center">
            {activeInstruction}
          </div>
        </div>
      )}

      {/* Ventana de identificación de valor ráster sobre el mapa */}
      <MapIdentifyPopover
        loading={identifyLoading}
        result={identifyResult}
        onClose={onClearIdentify}
      />

      {/* Controles de navegación del mapa y reapertura del panel derecho */}
      <div className="absolute top-3 right-3 z-[400] flex items-start gap-2">
        <div
          role="group"
          aria-label="Controles de acercamiento y navegación"
          className="flex flex-col bg-white/95 dark:bg-[#111822]/95 border border-slate-200 dark:border-slate-700 rounded-md overflow-hidden"
        >
          <button
            type="button"
            onClick={handleZoomIn}
            title="Acercar mapa"
            aria-label="Acercar mapa"
            className="w-10 h-10 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 border-b border-slate-200 dark:border-slate-700 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-teal-600"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleZoomOut}
            title="Alejar mapa"
            aria-label="Alejar mapa"
            className="w-10 h-10 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 border-b border-slate-200 dark:border-slate-700 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-teal-600"
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onResetMexico}
            title="Restablecer vista en México"
            aria-label="Restablecer vista en México"
            className="w-10 h-10 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-teal-600"
          >
            <Compass className="w-4 h-4" />
          </button>
        </div>

        {!rightPanelOpen && (
          <button
            type="button"
            onClick={onToggleRightPanel}
            title="Expandir panel de resultados"
            aria-label="Expandir panel de resultados"
            className="flex items-center gap-2 h-10 px-3 bg-white/95 dark:bg-[#111822]/95 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 whitespace-nowrap"
          >
            <span>Resultados</span>
            <PanelRightOpen className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
          </button>
        )}
      </div>

      {/* Leyenda dinámica de capas bioclimáticas */}
      <DynamicRasterLegend
        diagnostics={bioclimDiagnostics}
        primaryStyle={primaryRasterStyle}
        primaryOverlay={primaryRasterOverlay}
        compareEnabled={isComparisonVisible}
        compareStyle={compareRasterStyle}
        compareOverlay={compareRasterOverlay}
      />

      {/* Barra inferior de lectura continua de coordenadas del cursor */}
      <div
        aria-live="polite"
        className="absolute bottom-9 left-2.5 z-[400] pointer-events-none"
      >
        <div className="inline-flex items-center gap-3 px-2.5 py-1.5 bg-white/92 dark:bg-[#111822]/92 border border-slate-200 dark:border-slate-700 rounded text-[11.5px] font-mono tabular-nums text-slate-800 dark:text-slate-200">
          <span className="text-slate-500 dark:text-slate-400">Cursor</span>
          {cursorCoords ? (
            <>
              <span>
                Lat{' '}
                <strong className="font-semibold text-slate-900 dark:text-white">
                  {formatDecimalCoord(cursorCoords.lat, 5)}°
                </strong>
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                /
              </span>
              <span>
                Lon{' '}
                <strong className="font-semibold text-slate-900 dark:text-white">
                  {formatDecimalCoord(cursorCoords.lng, 5)}°
                </strong>
              </span>
            </>
          ) : (
            <span className="text-slate-500 dark:text-slate-400">Desplace el puntero sobre el mapa</span>
          )}
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
            ·
          </span>
          <span>Z {viewport.zoom}</span>
        </div>
      </div>
    </section>
  );
}
