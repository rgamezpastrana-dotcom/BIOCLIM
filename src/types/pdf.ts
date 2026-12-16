import type {
  BioclimPointResult,
  RasterSourceDiagnostics,
} from './bioclima';
import type {
  BioclimLocalityRecord,
  DistanceMetric,
  NormalizationMethod,
} from './comparison';
import type { SourceComparisonRow } from './chelsa';
import type { BasemapId, SelectedLocation } from './geo';

export type PdfDpiOption = 300 | 600;

export interface RenderedPdfImage {
  dataUrl: string;
  format: 'PNG' | 'JPEG';
  widthPx: number;
  heightPx: number;
  widthMm: number;
  heightMm: number;
  dpi: PdfDpiOption;
  tilesLoaded?: number;
  tilesAttempted?: number;
}

export interface PointPdfReportInput {
  selectedLocation: SelectedLocation;
  pointResult: BioclimPointResult;
  diagnostics: RasterSourceDiagnostics | null;
  basemap: BasemapId;
  viewportZoom: number;
  dpi: PdfDpiOption;
  onProgress?: (message: string) => void;
}

export interface WorldClimChelsaComparisonPdfInput {
  selectedLocation: SelectedLocation;
  rows: SourceComparisonRow[];
  worldclimDiagnostics: RasterSourceDiagnostics | null;
  chelsaDiagnostics: RasterSourceDiagnostics | null;
  pixel: BioclimPointResult['pixel'];
  basemap: BasemapId;
  viewportZoom: number;
  dpi: PdfDpiOption;
  onProgress?: (message: string) => void;
}

export interface ComparisonPdfReportInput {
  localities: BioclimLocalityRecord[];
  selectedVariableCodes: string[];
  normalization: NormalizationMethod;
  distanceMetric: DistanceMetric;
  singleVariableCode: string;
  basemap: BasemapId;
  dpi: PdfDpiOption;
  onProgress?: (message: string) => void;
}
