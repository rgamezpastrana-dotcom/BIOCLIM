import type {
  BioclimLocalityRecord,
  DistanceMatrixCell,
  DistanceMetric,
  NormalizationMethod,
  TransformedMatrixResult,
  VariableStatsSummary,
} from '../types/comparison';

/**
 * Calcula estadísticos descriptivos por variable entre las localidades comparadas,
 * excluyendo NoData (null) y preservando los valores cero reales (0).
 */
export function computeVariableSummaries(
  localities: BioclimLocalityRecord[],
  variableCodes: string[],
): Record<string, VariableStatsSummary> {
  const summaries: Record<string, VariableStatsSummary> = {};

  for (const code of variableCodes) {
    const valid: number[] = [];
    for (const loc of localities) {
      const v = loc.values[code];
      if (v !== null && v !== undefined && Number.isFinite(v)) {
        valid.push(v);
      }
    }

    if (valid.length === 0) {
      summaries[code] = {
        code,
        count: 0,
        min: null,
        max: null,
        mean: null,
        stdDev: null,
        isConstant: true,
      };
      continue;
    }

    let min = valid[0];
    let max = valid[0];
    let sum = 0;
    for (const v of valid) {
      if (v < min) min = v;
      if (v > max) max = v;
      sum += v;
    }
    const mean = sum / valid.length;

    let stdDev = 0;
    if (valid.length >= 2) {
      let sqSum = 0;
      for (const v of valid) {
        const diff = v - mean;
        sqSum += diff * diff;
      }
      // Desviación estándar muestral (n - 1) estándar en análisis multivariado ecológico
      stdDev = Math.sqrt(sqSum / (valid.length - 1));
    }

    summaries[code] = {
      code,
      count: valid.length,
      min,
      max,
      mean,
      stdDev,
      isConstant: Math.abs(max - min) < 1e-12,
    };
  }

  return summaries;
}

/**
 * Transforma variables bioclimáticas a una escala adimensional común:
 * - 'minmax': Normalización mínimo–máximo al intervalo [0, 1].
 * - 'zscore': Estandarización mediante puntuaciones Z: (x - media) / desviación estándar muestral.
 * Garantiza que nunca se combinen directamente variables con unidades físicas heterogéneas.
 */
export function computeTransformedMatrix(
  localities: BioclimLocalityRecord[],
  variableCodes: string[],
  method: NormalizationMethod,
): TransformedMatrixResult {
  const variableStats = computeVariableSummaries(localities, variableCodes);
  const valuesByLocality: Record<string, Record<string, number | null>> = {};

  let globalMin = Number.POSITIVE_INFINITY;
  let globalMax = Number.NEGATIVE_INFINITY;

  for (const loc of localities) {
    const row: Record<string, number | null> = {};

    for (const code of variableCodes) {
      const raw = loc.values[code];
      const stats = variableStats[code];

      if (raw === null || raw === undefined || !Number.isFinite(raw) || stats.count === 0) {
        row[code] = null;
        continue;
      }

      let transformed: number;
      if (method === 'minmax') {
        if (stats.isConstant || stats.min === null || stats.max === null) {
          transformed = 0.5;
        } else {
          transformed = (raw - stats.min) / (stats.max - stats.min);
        }
      } else {
        if (
          stats.isConstant ||
          stats.mean === null ||
          stats.stdDev === null ||
          stats.stdDev < 1e-12
        ) {
          transformed = 0;
        } else {
          transformed = (raw - stats.mean) / stats.stdDev;
        }
      }

      row[code] = transformed;
      if (transformed < globalMin) globalMin = transformed;
      if (transformed > globalMax) globalMax = transformed;
    }

    valuesByLocality[loc.id] = row;
  }

  if (!Number.isFinite(globalMin) || !Number.isFinite(globalMax)) {
    globalMin = method === 'minmax' ? 0 : -2;
    globalMax = method === 'minmax' ? 1 : 2;
  } else if (method === 'minmax') {
    globalMin = 0;
    globalMax = 1;
  } else {
    const absBound = Math.max(1.5, Math.ceil(Math.max(Math.abs(globalMin), Math.abs(globalMax)) * 2) / 2);
    globalMin = -absBound;
    globalMax = absBound;
  }

  return {
    method,
    variableStats,
    valuesByLocality,
    globalMin,
    globalMax,
  };
}

/**
 * Calcula la matriz de diferencias absolutas Δ(fila − columna) para una sola variable
 * en su unidad física original (°C, mm, %, °C × 100).
 */
export function computeDifferenceMatrix(
  localities: BioclimLocalityRecord[],
  variableCode: string,
): (number | null)[][] {
  return localities.map((rowLoc) => {
    const vRow = rowLoc.values[variableCode];
    return localities.map((colLoc) => {
      const vCol = colLoc.values[variableCode];
      if (
        vRow === null ||
        vRow === undefined ||
        vCol === null ||
        vCol === undefined ||
        !Number.isFinite(vRow) ||
        !Number.isFinite(vCol)
      ) {
        return null;
      }
      return vRow - vCol;
    });
  });
}

/**
 * Calcula la matriz simétrica de distancias bioclimáticas multivariadas (Euclidiana o Manhattan)
 * estrictamente sobre las variables normalizadas o estandarizadas (nunca en unidades crudas mixtas).
 */
export function computeBioclimaticDistanceMatrix(
  localities: BioclimLocalityRecord[],
  variableCodes: string[],
  transformed: TransformedMatrixResult,
  metric: DistanceMetric,
): DistanceMatrixCell[][] {
  return localities.map((locA, rowIdx) =>
    localities.map((locB, colIdx) => {
      if (rowIdx === colIdx) {
        let validCount = 0;
        for (const code of variableCodes) {
          if (transformed.valuesByLocality[locA.id]?.[code] !== null) {
            validCount += 1;
          }
        }
        return { distance: 0, sharedVariables: validCount };
      }

      const rowA = transformed.valuesByLocality[locA.id] ?? {};
      const rowB = transformed.valuesByLocality[locB.id] ?? {};

      let acc = 0;
      let shared = 0;

      for (const code of variableCodes) {
        const a = rowA[code];
        const b = rowB[code];
        if (a === null || a === undefined || b === null || b === undefined) {
          continue;
        }
        const diff = a - b;
        acc += metric === 'euclidean' ? diff * diff : Math.abs(diff);
        shared += 1;
      }

      if (shared === 0) {
        return { distance: null, sharedVariables: 0 };
      }

      return {
        distance: metric === 'euclidean' ? Math.sqrt(acc) : acc,
        sharedVariables: shared,
      };
    }),
  );
}
