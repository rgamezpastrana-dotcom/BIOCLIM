import type { BasemapConfig, BasemapId, MapViewportState } from '../types/geo';

/**
 * Vista cartográfica inicial centrada en la República Mexicana (WGS 84 / EPSG:4326).
 */
export const MEXICO_INITIAL_VIEWPORT: MapViewportState = {
  center: {
    lat: 23.6345,
    lng: -102.5528,
  },
  zoom: 5,
};

/**
 * Servicios cartográficos base autorizados de acceso público y compatibles con despliegues estáticos.
 */
export const BASEMAP_CONFIGS: Record<BasemapId, BasemapConfig> = {
  topographic: {
    id: 'topographic',
    name: 'Topográfico',
    shortDescription: 'Relieve, hidrografía, curvas y referencia fisiográfica.',
    provider: 'Esri World Topographic',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
    attribution:
      'Teselas &copy; <a href="https://www.esri.com/" target="_blank" rel="noopener noreferrer">Esri</a> — Esri, USGS, NOAA, FAO, GeoBase y comunidad SIG',
    maxZoom: 19,
  },
  osm: {
    id: 'osm',
    name: 'OpenStreetMap',
    shortDescription: 'Cartografía vectorial colaborativa, vialidades y localidades.',
    provider: 'OpenStreetMap',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">Colaboradores de OpenStreetMap</a>',
    maxZoom: 19,
  },
  satellite: {
    id: 'satellite',
    name: 'Satelital',
    shortDescription: 'Imágenes satelitales y aéreas de alta resolución espacial.',
    provider: 'Esri World Imagery',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution:
      'Imágenes &copy; <a href="https://www.esri.com/" target="_blank" rel="noopener noreferrer">Esri</a> — Maxar, Earthstar Geographics y comunidad SIG',
    maxZoom: 19,
  },
};

export const BASEMAP_LIST: BasemapConfig[] = [
  BASEMAP_CONFIGS.topographic,
  BASEMAP_CONFIGS.osm,
  BASEMAP_CONFIGS.satellite,
];
