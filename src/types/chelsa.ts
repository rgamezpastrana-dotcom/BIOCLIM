import type { BioclimVariableGroup, PixelGeometry, RasterValueStatus } from './bioclima';
import type { Coordinates } from './geo';

export type ClimateSourceMode = 'worldclim' | 'chelsa' | 'compare-sources' | 'custom';

export type ChelsaHostingMode =
  | 'official'
  | 'r2'
  | 'b2'
  | 'institutional'
  | 'multiband-remote'
  | 'local-multiband';

export type CustomScaleProfile = 'direct' | 'chelsa-v21' | 'custom-linear';

export interface ChelsaVariableMetadata {
  index: number; // 0..18
  bioNumber: number; // 1..19
  code: string; // BIO1..BIO19
  name: string;
  shortLabel: string;
  description: string;
  group: BioclimVariableGroup;
  originalUnit: string;
  displayUnit: string;
  scale: number;
  offset: number;
  defaultNoData: number;
  sampleTypeNote: string;
  homologatedWithWorldClim: boolean;
  transformationNote: string;
  comparabilityNote: string;
  /** Solo true para variables de razón física estricta (precipitación en mm), nunca °C */
  allowPercentageDiff: boolean;
  decimals: number;
  highlight: boolean;
  period: string;
  spatialResolution: string;
  sourceUrl: string;
}

export interface ChelsaConnectivityProbe {
  testedUrl: string;
  checkedAt: string;
  serverAvailable: boolean;
  corsCompatible: boolean;
  range206Supported: boolean;
  requiredHeadersPresent: boolean;
  metadataReadable: boolean;
  pixelExtractionOk: boolean;
  httpStatus: number | null;
  contentRange: string | null;
  contentLengthBytes: number | null;
  dimensions: { width: number; height: number } | null;
  crsCode: string | null;
  noDataValue: number | null;
  sampleLocationName: string;
  sampleCoordinates: Coordinates;
  sampleRawValue: number | null;
  sampleCelsiusValue: number | null;
  durationMs: number;
  summary: string;
  detail: string;
}

export type ChelsaBandReadStatus =
  | 'idle'
  | 'pending'
  | 'loading'
  | 'ok'
  | 'nodata'
  | 'out-of-bounds'
  | 'error';

export interface ChelsaBandReading {
  meta: ChelsaVariableMetadata;
  status: ChelsaBandReadStatus;
  valueStatus: RasterValueStatus | null;
  rawValue: number | null;
  value: number | null;
  noDataTag: number | null;
  sourceUrl: string;
  readDurationMs: number | null;
  errorMessage?: string;
}

export interface ChelsaPointQueryState {
  status: 'idle' | 'loading' | 'ok' | 'all-nodata' | 'out-of-bounds' | 'error';
  queryCoords: Coordinates | null;
  pixel: PixelGeometry | null;
  completedCount: number;
  totalCount: number;
  failedCount: number;
  activeBioNumbers: number[];
  bands: ChelsaBandReading[];
  readDurationMs: number | null;
  errorMessage?: string;
}

export interface SourceComparisonRow {
  code: string;
  name: string;
  shortLabel: string;
  group: BioclimVariableGroup;
  unit: string;
  decimals: number;
  worldclimValue: number | null;
  worldclimStatus: RasterValueStatus | 'missing';
  chelsaValue: number | null;
  chelsaStatus: RasterValueStatus | 'missing';
  absoluteDiff: number | null; // CHELSA - WorldClim
  percentDiff: number | null;
  percentDiffAllowed: boolean;
  percentDiffNote: string;
  homologated: boolean;
  transformationNote: string;
  comparabilityNote: string;
}
