import type { Coordinates } from './geo';

export type BioclimVariableGroup = 'thermal' | 'pluviometric';

export interface BioclimVariableSpec {
  index: number; // 0..18
  bandNumber: number; // 1..19
  code: string; // BIO1..BIO19
  name: string;
  shortLabel: string;
  unit: string;
  description: string;
  group: BioclimVariableGroup;
  decimals: number;
  highlight: boolean;
}

export type RasterValueStatus = 'valid' | 'zero' | 'nodata';

export interface BioclimBandReading {
  spec: BioclimVariableSpec;
  rawValue: number | null;
  value: number | null;
  status: RasterValueStatus;
}

export interface PixelGeometry {
  col: number;
  row: number;
  center: Coordinates;
  /** [[southLat, westLng], [northLat, eastLng]] */
  bounds: [[number, number], [number, number]];
  widthDeg: number;
  heightDeg: number;
  approxWidthKm: number;
  approxHeightKm: number;
}

export interface RasterScaleInfo {
  factor: number;
  isDirectPhysical: boolean;
  note: string;
}

export interface RasterValidationWarning {
  code: string;
  severity: 'info' | 'warning';
  message: string;
}

export type RemoteProtocolStatus = 'not-applicable' | 'supported' | 'unsupported' | 'blocked' | 'unknown';

export interface RemoteProbeDiagnostics {
  url: string;
  checkedAt: string;
  corsStatus: RemoteProtocolStatus;
  rangeStatus: RemoteProtocolStatus;
  httpStatus: number | null;
  contentLengthBytes: number | null;
  canConnectDirectly: boolean;
  summary: string;
  detail: string;
}

export interface RasterSourceDiagnostics {
  sourceType: 'local' | 'remote';
  sourceName: string;
  fileSizeBytes: number | null;
  datasetName: string;
  period: string;
  crsCode: string;
  crsName: string;
  isWgs84: boolean;
  width: number;
  height: number;
  bandCount: number;
  bandOrderNote: string;
  resolutionXDeg: number;
  resolutionYDeg: number;
  resolutionArcSec: number;
  approxResolutionKm: number;
  /** [minLng, minLat, maxLng, maxLat] */
  bbox: [number, number, number, number];
  sampleFormatLabel: string;
  noDataDescriptor: string;
  noDataTagValue: number | null;
  scaleInfo: RasterScaleInfo;
  storageLayout: string;
  corsStatus: RemoteProtocolStatus;
  rangeStatus: RemoteProtocolStatus;
  warnings: RasterValidationWarning[];
  loadedAt: string;
}

export type BioclimQueryStatus =
  | 'no-source'
  | 'idle'
  | 'loading'
  | 'ok'
  | 'all-nodata'
  | 'out-of-bounds'
  | 'error';

export type BioclimErrorCategory = 'cors' | 'network' | 'format' | 'read';

export interface BioclimPointResult {
  status: BioclimQueryStatus;
  queryCoords: Coordinates | null;
  pixel: PixelGeometry | null;
  readings: BioclimBandReading[];
  validCount: number;
  zeroCount: number;
  noDataCount: number;
  readDurationMs: number | null;
  errorMessage?: string;
  errorCategory?: BioclimErrorCategory;
}
