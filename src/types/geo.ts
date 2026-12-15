export interface Coordinates {
  lat: number;
  lng: number;
}

export interface DMSComponent {
  degrees: number;
  minutes: number;
  seconds: number;
  hemisphere: 'N' | 'S' | 'E' | 'O';
}

export interface DMSCoordinates {
  lat: DMSComponent;
  lng: DMSComponent;
  formattedLat: string;
  formattedLng: string;
}

export interface UTMCoordinates {
  zone: number;
  hemisphere: 'N' | 'S';
  easting: number;
  northing: number;
  band: string;
}

export type BasemapId = 'topographic' | 'osm' | 'satellite';

export interface BasemapConfig {
  id: BasemapId;
  name: string;
  shortDescription: string;
  provider: string;
  url: string;
  attribution: string;
  maxZoom: number;
  subdomains?: string | string[];
}

export type MapToolMode =
  | 'select'
  | 'add-locality'
  | 'identify'
  | 'measure-distance'
  | 'measure-area';

export type SelectionSource = 'map-click' | 'manual-input' | 'locality-search' | 'marker-drag';

export interface LocalityInfo {
  displayName: string;
  primaryName: string;
  municipality?: string;
  state?: string;
  country?: string;
  category?: string;
}

export interface SelectedLocation {
  coordinates: Coordinates;
  source: SelectionSource;
  selectedAt: string;
  locality: LocalityInfo | null;
  localityStatus: 'idle' | 'loading' | 'loaded' | 'not-found' | 'error';
  localityError?: string;
}

export interface GeocodingResult {
  id: string;
  displayName: string;
  primaryName: string;
  secondaryContext: string;
  coordinates: Coordinates;
  boundingBox?: [number, number, number, number];
  locality: LocalityInfo;
}

export interface MeasurementSegment {
  fromIndex: number;
  toIndex: number;
  distanceMeters: number;
}

export interface MeasurementState {
  type: 'distance' | 'area' | null;
  vertices: Coordinates[];
  isFinished: boolean;
}

export interface MapViewportState {
  center: Coordinates;
  zoom: number;
}

export interface LayerVisibilityState {
  selectedPointMarker: boolean;
  measurementOverlay: boolean;
  bioclimPixelExtent: boolean;
  bioclimRasterCoverage: boolean;
  comparisonLocalities: boolean;
}

export type ThemeMode = 'light' | 'dark';
