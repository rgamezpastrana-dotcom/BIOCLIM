import type { BioclimVariableSpec, PixelGeometry, RasterValueStatus } from './bioclima';
import type { Coordinates } from './geo';

export type ColorRampId =
  | 'temp-cool-warm'
  | 'precip-blues'
  | 'viridis'
  | 'plasma'
  | 'inferno'
  | 'turbo';

export type ColorRampCategory = 'temperature' | 'precipitation' | 'perceptual' | 'alternative';

export interface ColorRampDefinition {
  id: ColorRampId;
  name: string;
  category: ColorRampCategory;
  description: string;
  stops: [number, number, number][];
}

export type ClassificationMode = 'continuous' | 'discrete';

export interface RasterLayerStyle {
  bandIndex: number; // 0..18
  visible: boolean;
  opacity: number; // 0..1
  rampId: ColorRampId;
  classification: ClassificationMode;
  classCount: number; // 5 | 7 | 9
  manualMin: number | null;
  manualMax: number | null;
}

export interface VisualizationWindowData {
  bandIndex: number;
  width: number;
  height: number;
  /** [[southLat, westLng], [northLat, eastLng]] */
  bounds: [[number, number], [number, number]];
  values: Float32Array;
  dataMin: number | null;
  dataMax: number | null;
  validPixels: number;
  zeroPixels: number;
  noDataPixels: number;
  isDownsampled: boolean;
  sourcePixelWindow: [number, number, number, number];
  readDurationMs: number;
}

export interface RenderedRasterOverlay {
  bandIndex: number;
  spec: BioclimVariableSpec;
  dataUrl: string;
  bounds: [[number, number], [number, number]];
  dataMin: number | null;
  dataMax: number | null;
  displayMin: number;
  displayMax: number;
  isManualRange: boolean;
  isDownsampled: boolean;
  validPixels: number;
  zeroPixels: number;
  noDataPixels: number;
  readDurationMs: number;
}

export interface IdentifiedBandValue {
  spec: BioclimVariableSpec;
  value: number | null;
  status: RasterValueStatus;
}

export interface RasterIdentifyResult {
  status: 'ok' | 'all-nodata' | 'out-of-bounds' | 'error';
  coords: Coordinates;
  pixel: PixelGeometry | null;
  entries: IdentifiedBandValue[];
  errorMessage?: string;
}
