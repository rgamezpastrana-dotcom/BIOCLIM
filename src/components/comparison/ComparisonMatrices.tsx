import { useRef } from 'react';
import { Download } from 'lucide-react';
import { sampleRampRgb } from '../../config/colorRamps';
import { BIOCLIM_VARIABLES } from '../../config/worldclim';
import type {
  BioclimLocalityRecord,
  DistanceMatrixCell,
  DistanceMetric,
  TransformedMatrixResult,
} from '../../types/comparison';
import { downloadCsvFile, downloadSvgAsPng } from '../../utils/exportUtils';

const SPEC_BY_CODE = new Map(BIOCLIM_VARIABLES.map((v) => [v.code, v]));

function getMatrixPalette(isDark: boolean) {
  return isDark
    ? {
        bg: '#0B1117',
        cellEmpty: '#1A2431',
        border: '#243142',
        text: '#E2E8F0',
        muted: '#94A3B8',
      }
    : {
        bg: '#FFFFFF',
        cellEmpty: '#F1F5F9',
        border: '#E2E8F0',
        text: '#0F172A',
        muted: '#475569',
      };
}

function contrastTextColor(r: number, g: number, b: number): string {
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.54 ? '#0F172A' : '#F8FAFC';
}

function divergingColor(tSigned: number): [number, number, number] {
  // tSigned in [-1, 1]: blue (#1D4ED8) -> white (#F8FAFC) -> crimson (#DC2626)
  const clamped = Math.max(-1, Math.min(1, tSigned));
  if (clamped < 0) {
    const u = Math.abs(clamped);
    return [
      Math.round(248 + (29 - 248) * u),
      Math.round(250 + (78 - 250) * u),
      Math.round(252 + (216 - 252) * u),
    ];
  }
  const u = clamped;
  return [
    Math.round(248 + (220 - 248) * u),
    Math.round(250 + (38 - 250) * u),
    Math.round(252 + (38 - 252) * u),
  ];
}

/**
 * 4. Matriz de calor (Localidades × Variables seleccionadas en escala normalizada/estandarizada).
 */
export function BioclimaticHeatmap({
  localities,
  variableCodes,
  transformed,
  isDark,
}: {
  localities: BioclimLocalityRecord[];
  variableCodes: string[];
  transformed: TransformedMatrixResult;
  isDark: boolean;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const pal = getMatrixPalette(isDark);

  const cellW = 46;
  const cellH = 34;
  const margin = { top: 82, right: 24, bottom: 56, left: 176 };
  const width = Math.max(640, margin.left + variableCodes.length * cellW + margin.right);
  const height = margin.top + localities.length * cellH + margin.bottom;

  const isZ = transformed.method === 'zscore';
  const absMaxZ = Math.max(1.5, Math.abs(transformed.globalMax), Math.abs(transformed.globalMin));

  const handleExportCsv = () => {
    const headers = ['Código', 'Localidad', ...variableCodes];
    const rows = localities.map((loc) => [
      loc.code,
      loc.name,
      ...variableCodes.map((code) => {
        const v = transformed.valuesByLocality[loc.id]?.[code];
        return v === null || v === undefined ? 'NoData' : v.toFixed(4);
      }),
    ]);
    downloadCsvFile(`BIOCLIMA_matriz_calor_${transformed.method}.csv`, headers, rows, [
      `BIOCLIMA - Matriz de calor (${isZ ? 'Estandarización Z' : 'Normalización Min-Max [0, 1]'})`,
      'Fuente: WorldClim 2.1 (1970-2000)',
    ]);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Matriz de calor bioclimática ({localities.length} × {variableCodes.length})
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isZ
              ? 'Puntuaciones Z con escala divergente centrada en Z = 0 (azul < media, rojo > media).'
              : 'Normalización Min–Max [0, 1] con rampa perceptualmente uniforme Viridis.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 bg-white dark:bg-[#111822] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={() =>
              void downloadSvgAsPng(
                svgRef.current,
                `BIOCLIMA_matriz_calor_${transformed.method}.png`,
                pal.bg,
              )
            }
            className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 bg-white dark:bg-[#111822] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>PNG</span>
          </button>
        </div>
      </div>

      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md bg-white dark:bg-[#0B1117]">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[600px] h-auto block"
          role="img"
          aria-label="Matriz de calor bioclimática"
        >
          <rect x={0} y={0} width={width} height={height} fill={pal.bg} />

          <text
            x={margin.left}
            y={26}
            fill={pal.text}
            fontSize={13}
            fontWeight={600}
            fontFamily="IBM Plex Sans, sans-serif"
          >
            Matriz de calor — {isZ ? 'Puntuaciones Z (σ)' : 'Normalización Min–Max [0, 1]'}
          </text>
          <text
            x={margin.left}
            y={42}
            fill={pal.muted}
            fontSize={10.5}
            fontFamily="IBM Plex Mono, monospace"
          >
            WorldClim 2.1 (1970–2000) · Valores adimensionales por variable
          </text>

          {/* Encabezados de columnas BIO */}
          {variableCodes.map((code, colIdx) => (
            <text
              key={code}
              x={margin.left + colIdx * cellW + cellW / 2}
              y={margin.top - 10}
              textAnchor="middle"
              fill={pal.text}
              fontSize={10}
              fontWeight={600}
              fontFamily="IBM Plex Mono, monospace"
            >
              {code}
            </text>
          ))}

          {/* Filas por localidad */}
          {localities.map((loc, rowIdx) => {
            const y = margin.top + rowIdx * cellH;
            const rowLabel =
              loc.name.length > 18 ? `${loc.code} · ${loc.name.slice(0, 17)}…` : `${loc.code} · ${loc.name}`;
            const row = transformed.valuesByLocality[loc.id] ?? {};

            return (
              <g key={loc.id}>
                <circle cx={18} cy={y + cellH / 2} r={4.5} fill={loc.markerColor} />
                <text
                  x={margin.left - 10}
                  y={y + cellH / 2 + 4}
                  textAnchor="end"
                  fill={pal.text}
                  fontSize={11}
                  fontFamily="IBM Plex Sans, sans-serif"
                >
                  {rowLabel}
                </text>

                {variableCodes.map((code, colIdx) => {
                  const x = margin.left + colIdx * cellW;
                  const val = row[code];
                  if (val === null || val === undefined || !Number.isFinite(val)) {
                    return (
                      <g key={code}>
                        <rect
                          x={x + 1}
                          y={y + 1}
                          width={cellW - 2}
                          height={cellH - 2}
                          fill={pal.cellEmpty}
                        />
                        <text
                          x={x + cellW / 2}
                          y={y + cellH / 2 + 3.5}
                          textAnchor="middle"
                          fill={pal.muted}
                          fontSize={9}
                          fontFamily="IBM Plex Mono, monospace"
                        >
                          ND
                        </text>
                      </g>
                    );
                  }

                  const [r, g, b] = isZ
                    ? divergingColor(val / absMaxZ)
                    : sampleRampRgb('viridis', val);
                  const txtColor = contrastTextColor(r, g, b);

                  return (
                    <g key={code}>
                      <rect
                        x={x + 1}
                        y={y + 1}
                        width={cellW - 2}
                        height={cellH - 2}
                        fill={`rgb(${r}, ${g}, ${b})`}
                      />
                      <text
                        x={x + cellW / 2}
                        y={y + cellH / 2 + 3.5}
                        textAnchor="middle"
                        fill={txtColor}
                        fontSize={9.5}
                        fontWeight={500}
                        fontFamily="IBM Plex Mono, monospace"
                      >
                        {val.toFixed(2)}
                      </text>
                    </g>
                  );
                })}
              </g>
            );
          })}

          {/* Barra de referencia cromática inferior */}
          <g transform={`translate(${margin.left}, ${height - 30})`}>
            {Array.from({ length: 40 }, (_, i) => {
              const t = i / 39;
              const [r, g, b] = isZ
                ? divergingColor(t * 2 - 1)
                : sampleRampRgb('viridis', t);
              return (
                <rect
                  key={i}
                  x={i * 5}
                  y={0}
                  width={5.5}
                  height={10}
                  fill={`rgb(${r}, ${g}, ${b})`}
                />
              );
            })}
            <text
              x={0}
              y={22}
              fill={pal.muted}
              fontSize={9.5}
              fontFamily="IBM Plex Mono, monospace"
            >
              {isZ ? (-absMaxZ).toFixed(1) : '0.00'}
            </text>
            <text
              x={100}
              y={22}
              textAnchor="middle"
              fill={pal.muted}
              fontSize={9.5}
              fontFamily="IBM Plex Mono, monospace"
            >
              {isZ ? '0.0 (media)' : '0.50'}
            </text>
            <text
              x={200}
              y={22}
              textAnchor="end"
              fill={pal.muted}
              fontSize={9.5}
              fontFamily="IBM Plex Mono, monospace"
            >
              {isZ ? `+${absMaxZ.toFixed(1)}` : '1.00'}
            </text>
          </g>
        </svg>
      </div>
    </div>
  );
}

/**
 * 5. Matriz de diferencias Δ(Fila − Columna) para una variable en su unidad física original.
 */
export function DifferenceMatrixView({
  localities,
  variableCode,
  matrix,
  isDark,
}: {
  localities: BioclimLocalityRecord[];
  variableCode: string;
  matrix: (number | null)[][];
  isDark: boolean;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const spec = SPEC_BY_CODE.get(variableCode) ?? BIOCLIM_VARIABLES[0];
  const pal = getMatrixPalette(isDark);

  let maxAbsDiff = 0;
  for (const row of matrix) {
    for (const cell of row) {
      if (cell !== null && Math.abs(cell) > maxAbsDiff) {
        maxAbsDiff = Math.abs(cell);
      }
    }
  }
  const safeMax = maxAbsDiff > 0 ? maxAbsDiff : 1;

  const cellW = 72;
  const cellH = 38;
  const margin = { top: 82, right: 24, bottom: 32, left: 176 };
  const width = Math.max(540, margin.left + localities.length * cellW + margin.right);
  const height = margin.top + localities.length * cellH + margin.bottom;

  const handleExportCsv = () => {
    const headers = [`Δ ${spec.code} (${spec.unit})`, ...localities.map((l) => `${l.code} (${l.name})`)];
    const rows = localities.map((rowLoc, rIdx) => [
      `${rowLoc.code} (${rowLoc.name})`,
      ...matrix[rIdx].map((val) => (val === null ? 'NoData' : val.toFixed(spec.decimals))),
    ]);
    downloadCsvFile(`BIOCLIMA_matriz_diferencias_${spec.code}.csv`, headers, rows, [
      `BIOCLIMA - Matriz de diferencias Δ(Fila - Columna) para ${spec.code} ${spec.name} (${spec.unit})`,
      'Fuente: WorldClim 2.1 (1970-2000)',
    ]);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Matriz de diferencias — {spec.code} ({spec.name})
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Diferencia directa Δ(Localidad fila − Localidad columna) en {spec.unit}.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 bg-white dark:bg-[#111822] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={() =>
              void downloadSvgAsPng(
                svgRef.current,
                `BIOCLIMA_diferencias_${spec.code}.png`,
                pal.bg,
              )
            }
            className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 bg-white dark:bg-[#111822] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>PNG</span>
          </button>
        </div>
      </div>

      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md bg-white dark:bg-[#0B1117]">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[520px] h-auto block"
          role="img"
          aria-label={`Matriz de diferencias para ${spec.code}`}
        >
          <rect x={0} y={0} width={width} height={height} fill={pal.bg} />

          <text
            x={margin.left}
            y={26}
            fill={pal.text}
            fontSize={13}
            fontWeight={600}
            fontFamily="IBM Plex Sans, sans-serif"
          >
            Matriz de diferencias: {spec.code} — {spec.name} ({spec.unit})
          </text>
          <text
            x={margin.left}
            y={42}
            fill={pal.muted}
            fontSize={10.5}
            fontFamily="IBM Plex Mono, monospace"
          >
            Celda = Fila − Columna · Signo positivo (+): fila mayor que columna
          </text>

          {localities.map((colLoc, colIdx) => (
            <text
              key={colLoc.id}
              x={margin.left + colIdx * cellW + cellW / 2}
              y={margin.top - 10}
              textAnchor="middle"
              fill={pal.text}
              fontSize={10.5}
              fontWeight={600}
              fontFamily="IBM Plex Mono, monospace"
            >
              {colLoc.code}
            </text>
          ))}

          {localities.map((rowLoc, rIdx) => {
            const y = margin.top + rIdx * cellH;
            const rowLabel =
              rowLoc.name.length > 18
                ? `${rowLoc.code} · ${rowLoc.name.slice(0, 17)}…`
                : `${rowLoc.code} · ${rowLoc.name}`;

            return (
              <g key={rowLoc.id}>
                <circle cx={18} cy={y + cellH / 2} r={4.5} fill={rowLoc.markerColor} />
                <text
                  x={margin.left - 10}
                  y={y + cellH / 2 + 4}
                  textAnchor="end"
                  fill={pal.text}
                  fontSize={11}
                  fontFamily="IBM Plex Sans, sans-serif"
                >
                  {rowLabel}
                </text>

                {matrix[rIdx].map((val, cIdx) => {
                  const x = margin.left + cIdx * cellW;
                  if (val === null) {
                    return (
                      <g key={cIdx}>
                        <rect
                          x={x + 1}
                          y={y + 1}
                          width={cellW - 2}
                          height={cellH - 2}
                          fill={pal.cellEmpty}
                        />
                        <text
                          x={x + cellW / 2}
                          y={y + cellH / 2 + 4}
                          textAnchor="middle"
                          fill={pal.muted}
                          fontSize={10}
                          fontFamily="IBM Plex Mono, monospace"
                        >
                          ND
                        </text>
                      </g>
                    );
                  }

                  const [r, g, b] = divergingColor(val / safeMax);
                  const txtColor = contrastTextColor(r, g, b);
                  const prefix = val > 0 ? '+' : '';

                  return (
                    <g key={cIdx}>
                      <rect
                        x={x + 1}
                        y={y + 1}
                        width={cellW - 2}
                        height={cellH - 2}
                        fill={rIdx === cIdx ? pal.cellEmpty : `rgb(${r}, ${g}, ${b})`}
                      />
                      <text
                        x={x + cellW / 2}
                        y={y + cellH / 2 + 4}
                        textAnchor="middle"
                        fill={rIdx === cIdx ? pal.muted : txtColor}
                        fontSize={10.5}
                        fontWeight={rIdx === cIdx ? 400 : 600}
                        fontFamily="IBM Plex Mono, monospace"
                      >
                        {prefix}
                        {val.toFixed(spec.decimals)}
                      </text>
                    </g>
                  );
                })}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

/**
 * 6. Matriz de distancias bioclimáticas multivariadas sobre espacio normalizado/estandarizado.
 */
export function DistanceMatrixView({
  localities,
  variableCodes,
  matrix,
  metric,
  methodLabel,
  isDark,
}: {
  localities: BioclimLocalityRecord[];
  variableCodes: string[];
  matrix: DistanceMatrixCell[][];
  metric: DistanceMetric;
  methodLabel: string;
  isDark: boolean;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const pal = getMatrixPalette(isDark);

  let maxDist = 0;
  let minPair: { a: string; b: string; d: number } | null = null;
  let maxPair: { a: string; b: string; d: number } | null = null;

  for (let i = 0; i < localities.length; i++) {
    for (let j = i + 1; j < localities.length; j++) {
      const d = matrix[i]?.[j]?.distance;
      if (d === null || d === undefined) continue;
      if (d > maxDist) maxDist = d;
      if (!minPair || d < minPair.d) {
        minPair = { a: localities[i].name, b: localities[j].name, d };
      }
      if (!maxPair || d > maxPair.d) {
        maxPair = { a: localities[i].name, b: localities[j].name, d };
      }
    }
  }
  const safeMax = maxDist > 0 ? maxDist : 1;

  const cellW = 72;
  const cellH = 38;
  const margin = { top: 82, right: 24, bottom: 32, left: 176 };
  const width = Math.max(540, margin.left + localities.length * cellW + margin.right);
  const height = margin.top + localities.length * cellH + margin.bottom;

  const metricLabel = metric === 'euclidean' ? 'Euclidiana' : 'Manhattan';

  const handleExportCsv = () => {
    const headers = [
      `Distancia ${metricLabel}`,
      ...localities.map((l) => `${l.code} (${l.name})`),
    ];
    const rows = localities.map((rowLoc, rIdx) => [
      `${rowLoc.code} (${rowLoc.name})`,
      ...matrix[rIdx].map((cell) => (cell.distance === null ? 'NoData' : cell.distance.toFixed(4))),
    ]);
    downloadCsvFile(`BIOCLIMA_distancias_${metric}.csv`, headers, rows, [
      `BIOCLIMA - Matriz de distancias bioclimáticas (${metricLabel}, ${methodLabel})`,
      `Variables incluidas (${variableCodes.length}): ${variableCodes.join(', ')}`,
      'Fuente: WorldClim 2.1 (1970-2000)',
    ]);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Matriz de distancias bioclimáticas ({metricLabel})
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Calculada estrictamente sobre {variableCodes.length} variables en {methodLabel}. Mayor
            valor indica mayor disimilitud climática.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 bg-white dark:bg-[#111822] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={() =>
              void downloadSvgAsPng(
                svgRef.current,
                `BIOCLIMA_distancias_${metric}.png`,
                pal.bg,
              )
            }
            className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 bg-white dark:bg-[#111822] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>PNG</span>
          </button>
        </div>
      </div>

      {minPair && maxPair && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
          <span>
            Par más similar:{' '}
            <strong className="text-slate-900 dark:text-slate-100">
              {minPair.a} — {minPair.b}
            </strong>{' '}
            <span className="font-mono tabular-nums">({minPair.d.toFixed(3)})</span>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Par más disímil:{' '}
            <strong className="text-slate-900 dark:text-slate-100">
              {maxPair.a} — {maxPair.b}
            </strong>{' '}
            <span className="font-mono tabular-nums">({maxPair.d.toFixed(3)})</span>
          </span>
        </div>
      )}

      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md bg-white dark:bg-[#0B1117]">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[520px] h-auto block"
          role="img"
          aria-label="Matriz de distancias bioclimáticas multivariadas"
        >
          <rect x={0} y={0} width={width} height={height} fill={pal.bg} />

          <text
            x={margin.left}
            y={26}
            fill={pal.text}
            fontSize={13}
            fontWeight={600}
            fontFamily="IBM Plex Sans, sans-serif"
          >
            Distancias bioclimáticas ({metricLabel}) — {methodLabel}
          </text>
          <text
            x={margin.left}
            y={42}
            fill={pal.muted}
            fontSize={10.5}
            fontFamily="IBM Plex Mono, monospace"
          >
            {variableCodes.length} variables seleccionadas · 0.000 indica perfiles idénticos
          </text>

          {localities.map((colLoc, colIdx) => (
            <text
              key={colLoc.id}
              x={margin.left + colIdx * cellW + cellW / 2}
              y={margin.top - 10}
              textAnchor="middle"
              fill={pal.text}
              fontSize={10.5}
              fontWeight={600}
              fontFamily="IBM Plex Mono, monospace"
            >
              {colLoc.code}
            </text>
          ))}

          {localities.map((rowLoc, rIdx) => {
            const y = margin.top + rIdx * cellH;
            const rowLabel =
              rowLoc.name.length > 18
                ? `${rowLoc.code} · ${rowLoc.name.slice(0, 17)}…`
                : `${rowLoc.code} · ${rowLoc.name}`;

            return (
              <g key={rowLoc.id}>
                <circle cx={18} cy={y + cellH / 2} r={4.5} fill={rowLoc.markerColor} />
                <text
                  x={margin.left - 10}
                  y={y + cellH / 2 + 4}
                  textAnchor="end"
                  fill={pal.text}
                  fontSize={11}
                  fontFamily="IBM Plex Sans, sans-serif"
                >
                  {rowLabel}
                </text>

                {matrix[rIdx].map((cell, cIdx) => {
                  const x = margin.left + cIdx * cellW;
                  if (cell.distance === null) {
                    return (
                      <g key={cIdx}>
                        <rect
                          x={x + 1}
                          y={y + 1}
                          width={cellW - 2}
                          height={cellH - 2}
                          fill={pal.cellEmpty}
                        />
                        <text
                          x={x + cellW / 2}
                          y={y + cellH / 2 + 4}
                          textAnchor="middle"
                          fill={pal.muted}
                          fontSize={10}
                          fontFamily="IBM Plex Mono, monospace"
                        >
                          ND
                        </text>
                      </g>
                    );
                  }

                  const t = cell.distance / safeMax;
                  const [r, g, b] = sampleRampRgb('precip-blues', t);
                  const txtColor = contrastTextColor(r, g, b);

                  return (
                    <g key={cIdx}>
                      <rect
                        x={x + 1}
                        y={y + 1}
                        width={cellW - 2}
                        height={cellH - 2}
                        fill={rIdx === cIdx ? pal.cellEmpty : `rgb(${r}, ${g}, ${b})`}
                      />
                      <text
                        x={x + cellW / 2}
                        y={y + cellH / 2 + 4}
                        textAnchor="middle"
                        fill={rIdx === cIdx ? pal.muted : txtColor}
                        fontSize={10.5}
                        fontWeight={rIdx === cIdx ? 400 : 600}
                        fontFamily="IBM Plex Mono, monospace"
                      >
                        {cell.distance.toFixed(3)}
                      </text>
                    </g>
                  );
                })}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
