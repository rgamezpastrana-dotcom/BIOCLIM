import type { Coordinates, MeasurementState, SelectedLocation } from '../types/geo';

/**
 * Contratos de arquitectura modular para etapas posteriores de BIOCLIMA.
 * Permiten acoplar proveedores de variables bioclimáticas, motores de análisis
 * espacial, resúmenes estadísticos y exportadores sin modificar el núcleo cartográfico.
 */

export interface SpatialContextSnapshot {
  selectedLocation: SelectedLocation | null;
  measurement: MeasurementState;
}

export interface BioclimaticDatasetContract {
  readonly id: string;
  readonly name: string;
  readonly source: string;
  readonly resolutionArcSec?: number;
  queryPoint(coords: Coordinates, signal?: AbortSignal): Promise<Record<string, number | null>>;
}

export interface SpatialAnalysisModuleContract<TResult = unknown> {
  readonly id: string;
  readonly label: string;
  execute(context: SpatialContextSnapshot, signal?: AbortSignal): Promise<TResult>;
}

export interface ExportAdapterContract<TPayload = unknown> {
  readonly id: string;
  readonly format: 'csv' | 'geojson' | 'json';
  readonly mimeType: string;
  serialize(payload: TPayload): string | Blob;
}
