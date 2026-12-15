import { useEffect, useRef } from 'react';
import L from 'leaflet';
import {
  Compass,
  Minus,
  PanelLeftOpen,
  PanelRightOpen,
  Plus,
} from 'lucide-react';
import { BASEMAP_CONFIGS, MEXICO_INITIAL_VIEWPORT } from '../../config/basemaps';
import type { MapNavigationCommand } from '../../hooks/useCartographyState';
import type { PixelGeometry } from '../../types/bioclima';
import type {
  BasemapId,
  Coordinates,
  LayerVisibilityState,
  MapToolMode,
  MapViewportState,
  MeasurementState,
  SelectedLocation,
} from '../../types/geo';
import {
  computePolygonMetrics,
  computePolylineMetrics,
  formatAreaPrimary,
  formatDecimalCoord,
  formatDistance,
  normalizeCoordinates,
} from '../../utils/geodesy';

interface MapViewportProps {
  basemap: BasemapId;
  toolMode: MapToolMode;
  selectedLocation: SelectedLocation | null;
  measurement: MeasurementState;
  layers: LayerVisibilityState;
  bioclimPixel: PixelGeometry | null;
  rasterBbox: [number, number, number, number] | null;
  cursorCoords: Coordinates | null;
  viewport: MapViewportState;
  navigationCommand: MapNavigationCommand | null;
  leftPanelOpen: boolean;
  rightPanelOpen: boolean;
  onToggleLeftPanel: () => void;
  onToggleRightPanel: () => void;
  onViewportChange: (viewport: MapViewportState) => void;
  onCursorMove: (coords: Coordinates | null) => void;
  onMapSelectPoint: (coords: Coordinates) => void;
  onMarkerDragEnd: (coords: Coordinates) => void;
  onAddMeasurementVertex: (coords: Coordinates) => void;
  onFinishMeasurement: () => void;
  onResetMexico: () => void;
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

export function MapViewport({
  basemap,
  toolMode,
  selectedLocation,
  measurement,
  layers,
  bioclimPixel,
  rasterBbox,
  cursorCoords,
  viewport,
  navigationCommand,
  leftPanelOpen,
  rightPanelOpen,
  onToggleLeftPanel,
  onToggleRightPanel,
  onViewportChange,
  onCursorMove,
  onMapSelectPoint,
  onMarkerDragEnd,
  onAddMeasurementVertex,
  onFinishMeasurement,
  onResetMexico,
}: MapViewportProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const measurementLayerRef = useRef<L.LayerGroup | null>(null);
  const previewLayerRef = useRef<L.LayerGroup | null>(null);
  const pixelExtentLayerRef = useRef<L.LayerGroup | null>(null);
  const rasterCoverageLayerRef = useRef<L.LayerGroup | null>(null);

  // Referencias estables para los listeners de Leaflet
  const toolModeRef = useRef(toolMode);
  const measurementRef = useRef(measurement);
  const callbacksRef = useRef({
    onViewportChange,
    onCursorMove,
    onMapSelectPoint,
    onMarkerDragEnd,
    onAddMeasurementVertex,
    onFinishMeasurement,
  });

  toolModeRef.current = toolMode;
  measurementRef.current = measurement;
  callbacksRef.current = {
    onViewportChange,
    onCursorMove,
    onMapSelectPoint,
    onMarkerDragEnd,
    onAddMeasurementVertex,
    onFinishMeasurement,
  };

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
    measurementLayerRef.current = L.layerGroup().addTo(map);
    previewLayerRef.current = L.layerGroup().addTo(map);

    const handleMoveEnd = () => {
      const center = map.getCenter();
      callbacksRef.current.onViewportChange({
        center: normalizeCoordinates({ lat: center.lat, lng: center.lng }),
        zoom: map.getZoom(),
      });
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

    map.on('moveend', handleMoveEnd);
    map.on('zoomend', handleMoveEnd);
    map.on('mousemove', handleMouseMove);
    map.on('mouseout', handleMouseOut);
    map.on('click', handleClick);
    map.on('dblclick', handleDoubleClick);

    mapRef.current = map;

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    resizeObserver.observe(el);

    return () => {
      resizeObserver.disconnect();
      map.off('moveend', handleMoveEnd);
      map.off('zoomend', handleMoveEnd);
      map.off('mousemove', handleMouseMove);
      map.off('mouseout', handleMouseOut);
      map.off('click', handleClick);
      map.off('dblclick', handleDoubleClick);
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      markerRef.current = null;
      measurementLayerRef.current = null;
      previewLayerRef.current = null;
      pixelExtentLayerRef.current = null;
      rasterCoverageLayerRef.current = null;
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

    // Vértices geodésicos numerados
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

  const handleZoomIn = () => {
    mapRef.current?.zoomIn();
  };

  const handleZoomOut = () => {
    mapRef.current?.zoomOut();
  };

  const activeInstruction =
    toolMode === 'measure-distance'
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

      {/* Aviso discreto de herramienta de medición activa */}
      {activeInstruction && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-[400] max-w-[min(90%,520px)] pointer-events-none">
          <div className="px-3.5 py-2 bg-slate-900/90 dark:bg-[#0B1117]/95 text-slate-50 border border-slate-700/80 rounded-md text-xs leading-snug text-center">
            {activeInstruction}
          </div>
        </div>
      )}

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
                Lat <strong className="font-semibold text-slate-900 dark:text-white">{formatDecimalCoord(cursorCoords.lat, 5)}°</strong>
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                /
              </span>
              <span>
                Lon <strong className="font-semibold text-slate-900 dark:text-white">{formatDecimalCoord(cursorCoords.lng, 5)}°</strong>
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
