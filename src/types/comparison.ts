import type { RasterValueStatus } from './bioclima';
import type { Coordinates } from './geo';

export interface BioclimLocalityRecord {
  id: string;
  code: string;
  name: string;
  coordinates: Coordinates;
  pixelCenter: Coordinates | null;
  markerColor: string;
  /** Valores originales BIO1..BIO19 (null representa NoData; 0 es valor cero real) */
  values: Record<string, number | null>;
  valueStatuses: Record<string, RasterValueStatus>;
  sourceName: string;
  datasetName: string;
  climatePeriod: string;
  resolutionArcSec: number;
  createdAt: string;
}

export interface LocalityCollection {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  localities: BioclimLocalityRecord[];
}

export type NormalizationMethod = 'minmax' | 'zscore';

export type DistanceMetric = 'euclidean' | 'manhattan';

export type ComparisonViewTab =
  | 'table'
  | 'bars'
  | 'profiles'
  | 'heatmap'
  | 'radar'
  | 'differences'
  | 'distances';

export interface VariableStatsSummary {
  code: string;
  count: number;
  min: number | null;
  max: number | null;
  mean: number | null;
  stdDev: number | null;
  isConstant: boolean;
}

export interface TransformedMatrixResult {
  method: NormalizationMethod;
  variableStats: Record<string, VariableStatsSummary>;
  /** valuesByLocality[localityId][bioCode] = transformed number | null */
  valuesByLocality: Record<string, Record<string, number | null>>;
  globalMin: number;
  globalMax: number;
}

export interface DistanceMatrixCell {
  distance: number | null;
  sharedVariables: number;
}

export const LOCALITY_MARKER_COLORS: readonly string[] = [
  '#0F766E', // Verde azulado científico
  '#2563EB', // Azul cobalto
  '#D97706', // Ámbar calibrado
  '#DC2626', // Carmesí
  '#7C3AED', // Violeta
  '#059669', // Esmeralda
  '#DB2777', // Magenta sobrio
  '#4F46E5', // Índigo
  '#B45309', // Ocre
  '#0284C7', // Cerúleo
];
