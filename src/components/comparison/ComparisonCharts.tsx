import { useRef } from 'react';
import { Download } from 'lucide-react';
import { BIOCLIM_VARIABLES } from '../../config/worldclim';
import type {
  BioclimLocalityRecord,
  TransformedMatrixResult,
} from '../../types/comparison';
import { downloadSvgAsPng } from '../../utils/exportUtils';

const SPEC_BY_CODE = new Map(BIOCLIM_VARIABLES.map((v) => [v.code, v]));

function getChartThemePalette(isDark: boolean) {
  return isDark
    ? {
        bg: '#0B1117',
        surface: '#111822',
        grid: '#243142',
        axis: '#64748B',
        text: '#E2E8F0',
        muted: '#94A3B8',
      }
    : {
        bg: '#FFFFFF',
        surface: '#F8FAFC',
        grid: '#E2E8F0',
        axis: '#64748B',
        text: '#0F172A',
        muted: '#475569',
      };
}

/**
 * 1. Gráfico de barras por variable individual con escala física común entre localidades.
 */
export function VariableBarChart({
  localities,
  variableCode,
  isDark,
}: {
  localities: BioclimLocalityRecord[];
  variableCode: string;
  isDark: boolean;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const spec = SPEC_BY_CODE.get(variableCode) ?? BIOCLIM_VARIABLES[0];
  const pal = getChartThemePalette(isDark);

  const values = localities.map((l) => l.values[spec.code]);
  const numericValues = values.filter((v): v is number => v !== null && Number.isFinite(v));

  let minVal = numericValues.length > 0 ? Math.min(0, ...numericValues) : 0;
  let maxVal = numericValues.length > 0 ? Math.max(0, ...numericValues) : 1;
  if (Math.abs(maxVal - minVal) < 1e-9) {
    maxVal = minVal + 1;
  }
  const pad = (maxVal - minVal) * 0.1;
  const domainMin = minVal < 0 ? minVal - pad : 0;
  const domainMax = maxVal > 0 ? maxVal + pad : 0;
  const span = domainMax - domainMin || 1;

  const width = 860;
  const rowHeight = 42;
  const margin = { top: 54, right: 92, bottom: 48, left: 196 };
  const plotW = width - margin.left - margin.right;
  const plotH = Math.max(120, localities.length * rowHeight);
  const height = margin.top + plotH + margin.bottom;

  const xOf = (val: number) => margin.left + ((val - domainMin) / span) * plotW;
  const zeroX = xOf(0);
  const tickCount = 5;
  const ticks = Array.from({ length: tickCount + 1 }, (_, i) => domainMin + (span * i) / tickCount);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {spec.code} · {spec.name} ({spec.unit})
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Escala física común en {spec.unit} entre las {localities.length} localidades comparadas.
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            void downloadSvgAsPng(
              svgRef.current,
              `BIOCLIMA_barras_${spec.code}.png`,
              pal.bg,
            )
          }
          className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 bg-white dark:bg-[#111822] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md transition-colors cursor-pointer whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Descargar PNG</span>
        </button>
      </div>

      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md bg-white dark:bg-[#0B1117]">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[640px] h-auto block"
          role="img"
          aria-label={`Gráfico de barras comparativo de ${spec.code} ${spec.name}`}
        >
          <rect x={0} y={0} width={width} height={height} fill={pal.bg} />

          {/* Título interno para exportación PNG */}
          <text
            x={margin.left}
            y={26}
            fill={pal.text}
            fontSize={13}
            fontWeight={600}
            fontFamily="IBM Plex Sans, sans-serif"
          >
            {spec.code} — {spec.name} ({spec.unit})
          </text>
          <text
            x={margin.left}
            y={42}
            fill={pal.muted}
            fontSize={10.5}
            fontFamily="IBM Plex Mono, monospace"
          >
            WorldClim 2.1 (1970–2000) · Escala común en {spec.unit}
          </text>

          {/* Cuadrícula vertical y etiquetas de eje X */}
          {ticks.map((tick, idx) => {
            const x = xOf(tick);
            return (
              <g key={idx}>
                <line
                  x1={x}
                  y1={margin.top}
                  x2={x}
                  y2={margin.top + plotH}
                  stroke={pal.grid}
                  strokeWidth={1}
                />
                <text
                  x={x}
                  y={margin.top + plotH + 18}
                  textAnchor="middle"
                  fill={pal.muted}
                  fontSize={10.5}
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {tick.toFixed(spec.decimals)}
                </text>
              </g>
            );
          })}

          {/* Línea base cero */}
          <line
            x1={zeroX}
            y1={margin.top}
            x2={zeroX}
            y2={margin.top + plotH}
            stroke={pal.axis}
            strokeWidth={1.5}
          />

          {/* Barras por localidad */}
          {localities.map((loc, idx) => {
            const yCenter = margin.top + idx * rowHeight + rowHeight / 2;
            const barH = 22;
            const val = loc.values[spec.code];
            const isNoData = val === null || val === undefined || !Number.isFinite(val);
            const label =
              loc.name.length > 22 ? `${loc.code} · ${loc.name.slice(0, 21)}…` : `${loc.code} · ${loc.name}`;

            const barX = isNoData ? zeroX : Math.min(zeroX, xOf(val));
            const barW = isNoData ? 0 : Math.max(2, Math.abs(xOf(val) - zeroX));

            return (
              <g key={loc.id}>
                <text
                  x={margin.left - 12}
                  y={yCenter + 4}
                  textAnchor="end"
                  fill={pal.text}
                  fontSize={11.5}
                  fontFamily="IBM Plex Sans, sans-serif"
                >
                  {label}
                </text>

                {isNoData ? (
                  <text
                    x={zeroX + 8}
                    y={yCenter + 4}
                    fill={pal.muted}
                    fontSize={11}
                    fontStyle="italic"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    NoData
                  </text>
                ) : (
                  <>
                    <rect
                      x={barX}
                      y={yCenter - barH / 2}
                      width={barW}
                      height={barH}
                      rx={3}
                      fill={loc.markerColor}
                      fillOpacity={0.9}
                    />
                    <text
                      x={val >= 0 ? barX + barW + 8 : barX - 8}
                      y={yCenter + 4}
                      textAnchor={val >= 0 ? 'start' : 'end'}
                      fill={pal.text}
                      fontSize={11}
                      fontWeight={600}
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      {val.toFixed(spec.decimals)} {spec.unit}
                    </text>
                  </>
                )}
              </g>
            );
          })}

          <text
            x={margin.left + plotW / 2}
            y={height - 10}
            textAnchor="middle"
            fill={pal.muted}
            fontSize={11}
            fontFamily="IBM Plex Sans, sans-serif"
          >
            {spec.name} ({spec.unit})
          </text>
        </svg>
      </div>
    </div>
  );
}

/**
 * 2. Perfiles bioclimáticos multivariados (siempre en escala normalizada Min–Max o Puntuaciones Z).
 */
export function BioclimaticProfileChart({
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
  const pal = getChartThemePalette(isDark);

  const width = Math.max(820, 140 + variableCodes.length * 46);
  const legendRows = Math.ceil(localities.length / 4);
  const margin = { top: 56, right: 32, bottom: 58 + legendRows * 22, left: 68 };
  const plotW = width - margin.left - margin.right;
  const plotH = 300;
  const height = margin.top + plotH + margin.bottom;

  const yMin = transformed.globalMin;
  const yMax = transformed.globalMax;
  const ySpan = yMax - yMin || 1;

  const xOf = (idx: number) =>
    variableCodes.length <= 1
      ? margin.left + plotW / 2
      : margin.left + (idx / (variableCodes.length - 1)) * plotW;
  const yOf = (val: number) => margin.top + plotH - ((val - yMin) / ySpan) * plotH;

  const yTicks =
    transformed.method === 'minmax'
      ? [0, 0.25, 0.5, 0.75, 1]
      : [-2, -1, 0, 1, 2].filter((t) => t >= yMin - 0.01 && t <= yMax + 0.01);

  const scaleTitle =
    transformed.method === 'minmax'
      ? 'Escala normalizada Min–Max [0, 1]'
      : 'Escala estandarizada en puntuaciones Z (σ)';

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Perfiles bioclimáticos comparados ({variableCodes.length} variables)
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {scaleTitle}. Las variables con unidades distintas se proyectan a una escala adimensional común.
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            void downloadSvgAsPng(
              svgRef.current,
              `BIOCLIMA_perfiles_${transformed.method}.png`,
              pal.bg,
            )
          }
          className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 bg-white dark:bg-[#111822] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md transition-colors cursor-pointer whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Descargar PNG</span>
        </button>
      </div>

      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md bg-white dark:bg-[#0B1117]">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[680px] h-auto block"
          role="img"
          aria-label="Perfiles bioclimáticos comparativos entre localidades"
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
            Perfiles bioclimáticos — {scaleTitle}
          </text>
          <text
            x={margin.left}
            y={42}
            fill={pal.muted}
            fontSize={10.5}
            fontFamily="IBM Plex Mono, monospace"
          >
            WorldClim 2.1 (1970–2000) · {localities.length} localidades · {variableCodes.length}{' '}
            variables seleccionadas
          </text>

          {/* Cuadrícula horizontal */}
          {yTicks.map((tick) => {
            const y = yOf(tick);
            const isReference = transformed.method === 'zscore' && tick === 0;
            return (
              <g key={tick}>
                <line
                  x1={margin.left}
                  y1={y}
                  x2={margin.left + plotW}
                  y2={y}
                  stroke={isReference ? pal.axis : pal.grid}
                  strokeWidth={isReference ? 1.5 : 1}
                  strokeDasharray={isReference ? '4 4' : undefined}
                />
                <text
                  x={margin.left - 10}
                  y={y + 4}
                  textAnchor="end"
                  fill={pal.muted}
                  fontSize={10.5}
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {tick.toFixed(transformed.method === 'minmax' ? 2 : 1)}
                </text>
              </g>
            );
          })}

          {/* Guías verticales y códigos BIO */}
          {variableCodes.map((code, idx) => {
            const x = xOf(idx);
            return (
              <g key={code}>
                <line
                  x1={x}
                  y1={margin.top}
                  x2={x}
                  y2={margin.top + plotH}
                  stroke={pal.grid}
                  strokeWidth={0.75}
                  strokeOpacity={0.6}
                />
                <text
                  x={x}
                  y={margin.top + plotH + 18}
                  textAnchor="middle"
                  fill={pal.text}
                  fontSize={10.5}
                  fontWeight={500}
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {code}
                </text>
              </g>
            );
          })}

          {/* Polilíneas por localidad (cortando segmentos si existe NoData) */}
          {localities.map((loc) => {
            const row = transformed.valuesByLocality[loc.id] ?? {};
            const segments: string[] = [];
            let currentPath: string[] = [];

            variableCodes.forEach((code, idx) => {
              const v = row[code];
              if (v === null || v === undefined || !Number.isFinite(v)) {
                if (currentPath.length >= 2) {
                  segments.push(currentPath.join(' '));
                }
                currentPath = [];
              } else {
                const cmd = currentPath.length === 0 ? 'M' : 'L';
                currentPath.push(`${cmd} ${xOf(idx).toFixed(1)} ${yOf(v).toFixed(1)}`);
              }
            });
            if (currentPath.length >= 2) {
              segments.push(currentPath.join(' '));
            }

            return (
              <g key={loc.id}>
                {segments.map((d, sIdx) => (
                  <path
                    key={sIdx}
                    d={d}
                    fill="none"
                    stroke={loc.markerColor}
                    strokeWidth={2.2}
                    strokeLinejoin="round"
                  />
                ))}
                {variableCodes.map((code, idx) => {
                  const v = row[code];
                  if (v === null || v === undefined || !Number.isFinite(v)) return null;
                  return (
                    <circle
                      key={code}
                      cx={xOf(idx)}
                      cy={yOf(v)}
                      r={3.5}
                      fill={loc.markerColor}
                      stroke={pal.bg}
                      strokeWidth={1.5}
                    />
                  );
                })}
              </g>
            );
          })}

          {/* Leyenda inferior */}
          {localities.map((loc, idx) => {
            const col = idx % 4;
            const rowIdx = Math.floor(idx / 4);
            const lx = margin.left + col * ((plotW + 20) / 4);
            const ly = margin.top + plotH + 44 + rowIdx * 22;
            const shortName = loc.name.length > 18 ? `${loc.name.slice(0, 17)}…` : loc.name;
            return (
              <g key={loc.id}>
                <line
                  x1={lx}
                  y1={ly}
                  x2={lx + 16}
                  y2={ly}
                  stroke={loc.markerColor}
                  strokeWidth={2.5}
                />
                <circle cx={lx + 8} cy={ly} r={3} fill={loc.markerColor} />
                <text
                  x={lx + 22}
                  y={ly + 4}
                  fill={pal.text}
                  fontSize={11}
                  fontFamily="IBM Plex Sans, sans-serif"
                >
                  {loc.code} · {shortName}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

/**
 * 3. Diagrama de radar con valores estrictamente normalizados (Min–Max o Puntuaciones Z).
 */
export function BioclimaticRadarChart({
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
  const pal = getChartThemePalette(isDark);

  if (variableCodes.length < 3) {
    return (
      <div className="p-4 border border-slate-200 dark:border-slate-800 rounded-md text-xs text-slate-600 dark:text-slate-400">
        Seleccione al menos 3 variables bioclimáticas para construir el diagrama de radar.
      </div>
    );
  }

  const width = 820;
  const height = 520;
  const cx = 310;
  const cy = 270;
  const radius = 190;
  const rings = [0.25, 0.5, 0.75, 1];
  const n = variableCodes.length;

  const angleOf = (index: number) => (Math.PI * 2 * index) / n - Math.PI / 2;

  const mapToUnitRadius = (val: number): number => {
    if (transformed.method === 'minmax') {
      return Math.max(0, Math.min(1, val));
    }
    const span = transformed.globalMax - transformed.globalMin || 1;
    return Math.max(0, Math.min(1, (val - transformed.globalMin) / span));
  };

  const scaleLabel =
    transformed.method === 'minmax'
      ? 'Valores normalizados Min–Max [0, 1]'
      : `Puntuaciones Z [${transformed.globalMin.toFixed(1)}, +${transformed.globalMax.toFixed(1)}]`;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Diagrama de radar bioclimático ({variableCodes.length} ejes)
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {scaleLabel} · Todos los ejes comparten escala adimensional calibrada.
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            void downloadSvgAsPng(
              svgRef.current,
              `BIOCLIMA_radar_${transformed.method}.png`,
              pal.bg,
            )
          }
          className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 bg-white dark:bg-[#111822] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md transition-colors cursor-pointer whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Descargar PNG</span>
        </button>
      </div>

      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md bg-white dark:bg-[#0B1117]">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[640px] h-auto block"
          role="img"
          aria-label="Diagrama de radar con valores bioclimáticos normalizados"
        >
          <rect x={0} y={0} width={width} height={height} fill={pal.bg} />

          <text
            x={28}
            y={28}
            fill={pal.text}
            fontSize={13}
            fontWeight={600}
            fontFamily="IBM Plex Sans, sans-serif"
          >
            Diagrama de radar — {scaleLabel}
          </text>
          <text
            x={28}
            y={44}
            fill={pal.muted}
            fontSize={10.5}
            fontFamily="IBM Plex Mono, monospace"
          >
            WorldClim 2.1 (1970–2000) · Comparación multivariada normalizada
          </text>

          {/* Anillos poligonales de referencia */}
          {rings.map((rNorm) => {
            const r = radius * rNorm;
            const pts = variableCodes
              .map((_, i) => {
                const a = angleOf(i);
                return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
              })
              .join(' ');
            const ringValue =
              transformed.method === 'minmax'
                ? rNorm.toFixed(2)
                : (
                    transformed.globalMin +
                    rNorm * (transformed.globalMax - transformed.globalMin)
                  ).toFixed(1);
            const isZeroZRing = transformed.method === 'zscore' && Math.abs(rNorm - 0.5) < 0.01;
            return (
              <g key={rNorm}>
                <polygon
                  points={pts}
                  fill="none"
                  stroke={isZeroZRing ? pal.axis : pal.grid}
                  strokeWidth={isZeroZRing ? 1.4 : 1}
                  strokeDasharray={isZeroZRing ? '4 3' : undefined}
                />
                <text
                  x={cx + 5}
                  y={cy - r + 11}
                  fill={pal.muted}
                  fontSize={9.5}
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {ringValue}
                </text>
              </g>
            );
          })}

          {/* Ejes radiales y etiquetas BIO */}
          {variableCodes.map((code, i) => {
            const a = angleOf(i);
            const xEnd = cx + radius * Math.cos(a);
            const yEnd = cy + radius * Math.sin(a);
            const lx = cx + (radius + 20) * Math.cos(a);
            const ly = cy + (radius + 20) * Math.sin(a);
            const anchor =
              Math.abs(Math.cos(a)) < 0.2 ? 'middle' : Math.cos(a) > 0 ? 'start' : 'end';

            return (
              <g key={code}>
                <line
                  x1={cx}
                  y1={cy}
                  x2={xEnd}
                  y2={yEnd}
                  stroke={pal.grid}
                  strokeWidth={1}
                />
                <text
                  x={lx}
                  y={ly + 4}
                  textAnchor={anchor}
                  fill={pal.text}
                  fontSize={10.5}
                  fontWeight={600}
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {code}
                </text>
              </g>
            );
          })}

          {/* Polígonos por localidad */}
          {localities.map((loc) => {
            const row = transformed.valuesByLocality[loc.id] ?? {};
            const pts: string[] = [];
            let missingAny = false;

            variableCodes.forEach((code, i) => {
              const v = row[code];
              if (v === null || v === undefined || !Number.isFinite(v)) {
                missingAny = true;
                return;
              }
              const r = mapToUnitRadius(v) * radius;
              const a = angleOf(i);
              pts.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`);
            });

            if (pts.length < 3) return null;

            return (
              <g key={loc.id}>
                <polygon
                  points={pts.join(' ')}
                  fill={loc.markerColor}
                  fillOpacity={0.16}
                  stroke={loc.markerColor}
                  strokeWidth={2}
                  strokeDasharray={missingAny ? '4 3' : undefined}
                />
              </g>
            );
          })}

          {/* Panel lateral de leyenda de localidades */}
          <g transform="translate(565, 92)">
            <text
              x={0}
              y={0}
              fill={pal.muted}
              fontSize={11}
              fontWeight={600}
              fontFamily="IBM Plex Sans, sans-serif"
            >
              Localidades comparadas
            </text>
            {localities.map((loc, idx) => {
              const ly = 26 + idx * 28;
              const shortName = loc.name.length > 22 ? `${loc.name.slice(0, 21)}…` : loc.name;
              return (
                <g key={loc.id}>
                  <rect
                    x={0}
                    y={ly - 10}
                    width={12}
                    height={12}
                    rx={2}
                    fill={loc.markerColor}
                  />
                  <text
                    x={18}
                    y={ly}
                    fill={pal.text}
                    fontSize={11.5}
                    fontFamily="IBM Plex Sans, sans-serif"
                  >
                    {loc.code} · {shortName}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
      </div>
    </div>
  );
}
