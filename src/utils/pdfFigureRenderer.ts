import { sampleRampRgb } from '../config/colorRamps';
import { BIOCLIM_VARIABLES } from '../config/worldclim';
import type {
  BioclimLocalityRecord,
  DistanceMatrixCell,
  DistanceMetric,
  TransformedMatrixResult,
} from '../types/comparison';
import type { PdfDpiOption, RenderedPdfImage } from '../types/pdf';

const SPEC_BY_CODE = new Map(BIOCLIM_VARIABLES.map((v) => [v.code, v]));

// Print-calibrated light palette (high contrast on crisp white paper)
const PRINT_PALETTE = {
  bg: '#FFFFFF',
  surface: '#F8FAFC',
  cellEmpty: '#F1F5F9',
  grid: '#E2E8F0',
  axis: '#475569',
  text: '#0F172A',
  muted: '#475569',
};

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function truncateText(text: string, maxLen: number): string {
  return text.length > maxLen ? `${text.slice(0, maxLen - 1)}…` : text;
}

function contrastTextColor(r: number, g: number, b: number): string {
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.54 ? '#0F172A' : '#F8FAFC';
}

function divergingColor(tSigned: number): [number, number, number] {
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
 * Rasteriza una cadena SVG vectorial a PNG de alta resolución física exacta (300 o 600 DPI).
 */
export async function rasterizeSvgStringAtDpi(
  svgMarkup: string,
  svgWidth: number,
  svgHeight: number,
  targetWidthMm: number,
  dpi: PdfDpiOption,
): Promise<RenderedPdfImage> {
  const aspect = svgHeight / Math.max(1, svgWidth);
  const targetHeightMm = targetWidthMm * aspect;
  const widthPx = Math.round((targetWidthMm / 25.4) * dpi);
  const heightPx = Math.round((targetHeightMm / 25.4) * dpi);

  const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () =>
        reject(new Error('No se pudo rasterizar la figura científica vectorial.'));
      image.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = widthPx;
    canvas.height = heightPx;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('No se pudo inicializar el lienzo de rasterización.');
    }

    ctx.fillStyle = PRINT_PALETTE.bg;
    ctx.fillRect(0, 0, widthPx, heightPx);
    ctx.drawImage(img, 0, 0, widthPx, heightPx);

    const dataUrl = canvas.toDataURL('image/png');
    canvas.width = 0;
    canvas.height = 0;

    return {
      dataUrl,
      format: 'PNG',
      widthPx,
      heightPx,
      widthMm: targetWidthMm,
      heightMm: targetHeightMm,
      dpi,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * 1. Gráfico de barras por variable individual (escala física común) listo para impresión.
 */
export async function renderBarChartForPdf(
  localities: BioclimLocalityRecord[],
  variableCode: string,
  targetWidthMm: number,
  dpi: PdfDpiOption,
): Promise<RenderedPdfImage> {
  const spec = SPEC_BY_CODE.get(variableCode) ?? BIOCLIM_VARIABLES[0];
  const pal = PRINT_PALETTE;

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
  const rowHeight = 38;
  const margin = { top: 56, right: 98, bottom: 46, left: 204 };
  const plotW = width - margin.left - margin.right;
  const plotH = Math.max(110, localities.length * rowHeight);
  const height = margin.top + plotH + margin.bottom;

  const xOf = (val: number) => margin.left + ((val - domainMin) / span) * plotW;
  const zeroX = xOf(0);
  const ticks = Array.from({ length: 6 }, (_, i) => domainMin + (span * i) / 5);

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect x="0" y="0" width="${width}" height="${height}" fill="${pal.bg}"/>`,
    `<text x="${margin.left}" y="24" fill="${pal.text}" font-size="13.5" font-weight="600" font-family="IBM Plex Sans, Arial, sans-serif">${escapeXml(`${spec.code} — ${spec.name} (${spec.unit})`)}</text>`,
    `<text x="${margin.left}" y="40" fill="${pal.muted}" font-size="10.5" font-family="IBM Plex Mono, Courier New, monospace">${escapeXml(`WorldClim 2.1 (1970–2000) · Escala física común en ${spec.unit} · ${dpi} DPI`)}</text>`,
  ];

  for (const tick of ticks) {
    const x = xOf(tick);
    parts.push(
      `<line x1="${x.toFixed(1)}" y1="${margin.top}" x2="${x.toFixed(1)}" y2="${margin.top + plotH}" stroke="${pal.grid}" stroke-width="1"/>`,
      `<text x="${x.toFixed(1)}" y="${margin.top + plotH + 17}" text-anchor="middle" fill="${pal.muted}" font-size="10.5" font-family="IBM Plex Mono, Courier New, monospace">${tick.toFixed(spec.decimals)}</text>`,
    );
  }

  parts.push(
    `<line x1="${zeroX.toFixed(1)}" y1="${margin.top}" x2="${zeroX.toFixed(1)}" y2="${margin.top + plotH}" stroke="${pal.axis}" stroke-width="1.5"/>`,
  );

  localities.forEach((loc, idx) => {
    const yCenter = margin.top + idx * rowHeight + rowHeight / 2;
    const barH = 20;
    const val = loc.values[spec.code];
    const isNoData = val === null || val === undefined || !Number.isFinite(val);
    const label = `${loc.code} · ${truncateText(loc.name, 22)}`;

    parts.push(
      `<text x="${margin.left - 12}" y="${(yCenter + 4).toFixed(1)}" text-anchor="end" fill="${pal.text}" font-size="11.5" font-family="IBM Plex Sans, Arial, sans-serif">${escapeXml(label)}</text>`,
    );

    if (isNoData) {
      parts.push(
        `<text x="${(zeroX + 8).toFixed(1)}" y="${(yCenter + 4).toFixed(1)}" fill="${pal.muted}" font-size="11" font-style="italic" font-family="IBM Plex Mono, Courier New, monospace">NoData</text>`,
      );
    } else {
      const barX = Math.min(zeroX, xOf(val));
      const barW = Math.max(2, Math.abs(xOf(val) - zeroX));
      const textX = val >= 0 ? barX + barW + 8 : barX - 8;
      const anchor = val >= 0 ? 'start' : 'end';
      parts.push(
        `<rect x="${barX.toFixed(1)}" y="${(yCenter - barH / 2).toFixed(1)}" width="${barW.toFixed(1)}" height="${barH}" rx="2.5" fill="${loc.markerColor}" fill-opacity="0.92"/>`,
        `<text x="${textX.toFixed(1)}" y="${(yCenter + 4).toFixed(1)}" text-anchor="${anchor}" fill="${pal.text}" font-size="11" font-weight="600" font-family="IBM Plex Mono, Courier New, monospace">${escapeXml(`${val.toFixed(spec.decimals)} ${spec.unit}`)}</text>`,
      );
    }
  });

  parts.push(
    `<text x="${(margin.left + plotW / 2).toFixed(1)}" y="${height - 10}" text-anchor="middle" fill="${pal.muted}" font-size="11" font-family="IBM Plex Sans, Arial, sans-serif">${escapeXml(`${spec.name} (${spec.unit})`)}</text>`,
    `</svg>`,
  );

  return rasterizeSvgStringAtDpi(parts.join(''), width, height, targetWidthMm, dpi);
}

/**
 * 2. Perfiles bioclimáticos normalizados / estandarizados para PDF.
 */
export async function renderProfileChartForPdf(
  localities: BioclimLocalityRecord[],
  variableCodes: string[],
  transformed: TransformedMatrixResult,
  targetWidthMm: number,
  dpi: PdfDpiOption,
): Promise<RenderedPdfImage> {
  const pal = PRINT_PALETTE;
  const width = Math.max(820, 140 + variableCodes.length * 46);
  const legendCols = 4;
  const legendRows = Math.max(1, Math.ceil(localities.length / legendCols));
  const margin = { top: 56, right: 32, bottom: 56 + legendRows * 22, left: 68 };
  const plotW = width - margin.left - margin.right;
  const plotH = 290;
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
      ? 'Normalización Min–Max [0, 1]'
      : 'Estandarización en puntuaciones Z (σ)';

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect x="0" y="0" width="${width}" height="${height}" fill="${pal.bg}"/>`,
    `<text x="${margin.left}" y="24" fill="${pal.text}" font-size="13.5" font-weight="600" font-family="IBM Plex Sans, Arial, sans-serif">${escapeXml(`Perfiles bioclimáticos — ${scaleTitle}`)}</text>`,
    `<text x="${margin.left}" y="40" fill="${pal.muted}" font-size="10.5" font-family="IBM Plex Mono, Courier New, monospace">${escapeXml(`WorldClim 2.1 (1970–2000) · ${localities.length} localidades · ${variableCodes.length} variables · ${dpi} DPI`)}</text>`,
  ];

  for (const tick of yTicks) {
    const y = yOf(tick);
    const isRef = transformed.method === 'zscore' && tick === 0;
    parts.push(
      `<line x1="${margin.left}" y1="${y.toFixed(1)}" x2="${margin.left + plotW}" y2="${y.toFixed(1)}" stroke="${isRef ? pal.axis : pal.grid}" stroke-width="${isRef ? 1.5 : 1}" ${isRef ? 'stroke-dasharray="4 4"' : ''}/>`,
      `<text x="${margin.left - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="${pal.muted}" font-size="10.5" font-family="IBM Plex Mono, Courier New, monospace">${tick.toFixed(transformed.method === 'minmax' ? 2 : 1)}</text>`,
    );
  }

  variableCodes.forEach((code, idx) => {
    const x = xOf(idx);
    parts.push(
      `<line x1="${x.toFixed(1)}" y1="${margin.top}" x2="${x.toFixed(1)}" y2="${margin.top + plotH}" stroke="${pal.grid}" stroke-width="0.75" stroke-opacity="0.75"/>`,
      `<text x="${x.toFixed(1)}" y="${margin.top + plotH + 18}" text-anchor="middle" fill="${pal.text}" font-size="10.5" font-weight="600" font-family="IBM Plex Mono, Courier New, monospace">${escapeXml(code)}</text>`,
    );
  });

  for (const loc of localities) {
    const row = transformed.valuesByLocality[loc.id] ?? {};
    const segments: string[] = [];
    let current: string[] = [];

    variableCodes.forEach((code, idx) => {
      const v = row[code];
      if (v === null || v === undefined || !Number.isFinite(v)) {
        if (current.length >= 2) segments.push(current.join(' '));
        current = [];
      } else {
        const cmd = current.length === 0 ? 'M' : 'L';
        current.push(`${cmd} ${xOf(idx).toFixed(1)} ${yOf(v).toFixed(1)}`);
      }
    });
    if (current.length >= 2) segments.push(current.join(' '));

    for (const d of segments) {
      parts.push(
        `<path d="${d}" fill="none" stroke="${loc.markerColor}" stroke-width="2.2" stroke-linejoin="round"/>`,
      );
    }

    variableCodes.forEach((code, idx) => {
      const v = row[code];
      if (v === null || v === undefined || !Number.isFinite(v)) return;
      parts.push(
        `<circle cx="${xOf(idx).toFixed(1)}" cy="${yOf(v).toFixed(1)}" r="3.5" fill="${loc.markerColor}" stroke="#FFFFFF" stroke-width="1.4"/>`,
      );
    });
  }

  localities.forEach((loc, idx) => {
    const col = idx % legendCols;
    const rowIdx = Math.floor(idx / legendCols);
    const lx = margin.left + col * ((plotW + 20) / legendCols);
    const ly = margin.top + plotH + 42 + rowIdx * 22;
    const label = `${loc.code} · ${truncateText(loc.name, 18)}`;
    parts.push(
      `<line x1="${lx.toFixed(1)}" y1="${ly}" x2="${(lx + 16).toFixed(1)}" y2="${ly}" stroke="${loc.markerColor}" stroke-width="2.5"/>`,
      `<circle cx="${(lx + 8).toFixed(1)}" cy="${ly}" r="3" fill="${loc.markerColor}"/>`,
      `<text x="${(lx + 22).toFixed(1)}" y="${ly + 4}" fill="${pal.text}" font-size="11" font-family="IBM Plex Sans, Arial, sans-serif">${escapeXml(label)}</text>`,
    );
  });

  parts.push(`</svg>`);
  return rasterizeSvgStringAtDpi(parts.join(''), width, height, targetWidthMm, dpi);
}

/**
 * 3. Matriz de calor bioclimática para PDF.
 */
export async function renderHeatmapForPdf(
  localities: BioclimLocalityRecord[],
  variableCodes: string[],
  transformed: TransformedMatrixResult,
  targetWidthMm: number,
  dpi: PdfDpiOption,
): Promise<RenderedPdfImage> {
  const pal = PRINT_PALETTE;
  const cellW = 46;
  const cellH = 34;
  const margin = { top: 80, right: 24, bottom: 54, left: 176 };
  const width = Math.max(640, margin.left + variableCodes.length * cellW + margin.right);
  const height = margin.top + localities.length * cellH + margin.bottom;

  const isZ = transformed.method === 'zscore';
  const absMaxZ = Math.max(1.5, Math.abs(transformed.globalMax), Math.abs(transformed.globalMin));

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect x="0" y="0" width="${width}" height="${height}" fill="${pal.bg}"/>`,
    `<text x="${margin.left}" y="24" fill="${pal.text}" font-size="13.5" font-weight="600" font-family="IBM Plex Sans, Arial, sans-serif">${escapeXml(`Matriz de calor — ${isZ ? 'Puntuaciones Z (σ)' : 'Normalización Min–Max [0, 1]'}`)}</text>`,
    `<text x="${margin.left}" y="40" fill="${pal.muted}" font-size="10.5" font-family="IBM Plex Mono, Courier New, monospace">${escapeXml(`WorldClim 2.1 (1970–2000) · Valores adimensionales · ${dpi} DPI`)}</text>`,
  ];

  variableCodes.forEach((code, colIdx) => {
    parts.push(
      `<text x="${margin.left + colIdx * cellW + cellW / 2}" y="${margin.top - 10}" text-anchor="middle" fill="${pal.text}" font-size="10" font-weight="600" font-family="IBM Plex Mono, Courier New, monospace">${escapeXml(code)}</text>`,
    );
  });

  localities.forEach((loc, rowIdx) => {
    const y = margin.top + rowIdx * cellH;
    const rowLabel = `${loc.code} · ${truncateText(loc.name, 18)}`;
    const row = transformed.valuesByLocality[loc.id] ?? {};

    parts.push(
      `<circle cx="18" cy="${y + cellH / 2}" r="4.5" fill="${loc.markerColor}"/>`,
      `<text x="${margin.left - 10}" y="${y + cellH / 2 + 4}" text-anchor="end" fill="${pal.text}" font-size="11" font-family="IBM Plex Sans, Arial, sans-serif">${escapeXml(rowLabel)}</text>`,
    );

    variableCodes.forEach((code, colIdx) => {
      const x = margin.left + colIdx * cellW;
      const val = row[code];
      if (val === null || val === undefined || !Number.isFinite(val)) {
        parts.push(
          `<rect x="${x + 1}" y="${y + 1}" width="${cellW - 2}" height="${cellH - 2}" fill="${pal.cellEmpty}"/>`,
          `<text x="${x + cellW / 2}" y="${y + cellH / 2 + 3.5}" text-anchor="middle" fill="${pal.muted}" font-size="9" font-family="IBM Plex Mono, Courier New, monospace">ND</text>`,
        );
      } else {
        const [r, g, b] = isZ
          ? divergingColor(val / absMaxZ)
          : sampleRampRgb('viridis', val);
        const txtColor = contrastTextColor(r, g, b);
        parts.push(
          `<rect x="${x + 1}" y="${y + 1}" width="${cellW - 2}" height="${cellH - 2}" fill="rgb(${r},${g},${b})"/>`,
          `<text x="${x + cellW / 2}" y="${y + cellH / 2 + 3.5}" text-anchor="middle" fill="${txtColor}" font-size="9.5" font-weight="500" font-family="IBM Plex Mono, Courier New, monospace">${val.toFixed(2)}</text>`,
        );
      }
    });
  });

  // Colorbar legend
  const barY = height - 30;
  for (let i = 0; i < 40; i++) {
    const t = i / 39;
    const [r, g, b] = isZ ? divergingColor(t * 2 - 1) : sampleRampRgb('viridis', t);
    parts.push(
      `<rect x="${margin.left + i * 5}" y="${barY}" width="5.5" height="10" fill="rgb(${r},${g},${b})"/>`,
    );
  }
  parts.push(
    `<text x="${margin.left}" y="${barY + 22}" fill="${pal.muted}" font-size="9.5" font-family="IBM Plex Mono, Courier New, monospace">${isZ ? (-absMaxZ).toFixed(1) : '0.00'}</text>`,
    `<text x="${margin.left + 100}" y="${barY + 22}" text-anchor="middle" fill="${pal.muted}" font-size="9.5" font-family="IBM Plex Mono, Courier New, monospace">${isZ ? '0.0 (media)' : '0.50'}</text>`,
    `<text x="${margin.left + 200}" y="${barY + 22}" text-anchor="end" fill="${pal.muted}" font-size="9.5" font-family="IBM Plex Mono, Courier New, monospace">${isZ ? `+${absMaxZ.toFixed(1)}` : '1.00'}</text>`,
    `</svg>`,
  );

  return rasterizeSvgStringAtDpi(parts.join(''), width, height, targetWidthMm, dpi);
}

/**
 * 4. Diagrama de radar bioclimático normalizado para PDF.
 */
export async function renderRadarChartForPdf(
  localities: BioclimLocalityRecord[],
  variableCodes: string[],
  transformed: TransformedMatrixResult,
  targetWidthMm: number,
  dpi: PdfDpiOption,
): Promise<RenderedPdfImage | null> {
  if (variableCodes.length < 3) return null;

  const pal = PRINT_PALETTE;
  const width = 820;
  const height = Math.max(500, 120 + localities.length * 28);
  const cx = 305;
  const cy = 266;
  const radius = 184;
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

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect x="0" y="0" width="${width}" height="${height}" fill="${pal.bg}"/>`,
    `<text x="28" y="26" fill="${pal.text}" font-size="13.5" font-weight="600" font-family="IBM Plex Sans, Arial, sans-serif">${escapeXml(`Diagrama de radar bioclimático — ${scaleLabel}`)}</text>`,
    `<text x="28" y="42" fill="${pal.muted}" font-size="10.5" font-family="IBM Plex Mono, Courier New, monospace">${escapeXml(`WorldClim 2.1 (1970–2000) · ${variableCodes.length} ejes adimensionales · ${dpi} DPI`)}</text>`,
  ];

  for (const rNorm of rings) {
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
    const isZero = transformed.method === 'zscore' && Math.abs(rNorm - 0.5) < 0.01;
    parts.push(
      `<polygon points="${pts}" fill="none" stroke="${isZero ? pal.axis : pal.grid}" stroke-width="${isZero ? 1.4 : 1}" ${isZero ? 'stroke-dasharray="4 3"' : ''}/>`,
      `<text x="${cx + 5}" y="${(cy - r + 11).toFixed(1)}" fill="${pal.muted}" font-size="9.5" font-family="IBM Plex Mono, Courier New, monospace">${ringValue}</text>`,
    );
  }

  variableCodes.forEach((code, i) => {
    const a = angleOf(i);
    const xEnd = cx + radius * Math.cos(a);
    const yEnd = cy + radius * Math.sin(a);
    const lx = cx + (radius + 20) * Math.cos(a);
    const ly = cy + (radius + 20) * Math.sin(a);
    const anchor = Math.abs(Math.cos(a)) < 0.2 ? 'middle' : Math.cos(a) > 0 ? 'start' : 'end';
    parts.push(
      `<line x1="${cx}" y1="${cy}" x2="${xEnd.toFixed(1)}" y2="${yEnd.toFixed(1)}" stroke="${pal.grid}" stroke-width="1"/>`,
      `<text x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="${anchor}" fill="${pal.text}" font-size="10.5" font-weight="600" font-family="IBM Plex Mono, Courier New, monospace">${escapeXml(code)}</text>`,
    );
  });

  for (const loc of localities) {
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
    if (pts.length < 3) continue;
    parts.push(
      `<polygon points="${pts.join(' ')}" fill="${loc.markerColor}" fill-opacity="0.16" stroke="${loc.markerColor}" stroke-width="2" ${missingAny ? 'stroke-dasharray="4 3"' : ''}/>`,
    );
  }

  parts.push(
    `<text x="556" y="88" fill="${pal.muted}" font-size="11" font-weight="600" font-family="IBM Plex Sans, Arial, sans-serif">Localidades comparadas</text>`,
  );
  localities.forEach((loc, idx) => {
    const ly = 114 + idx * 26;
    const label = `${loc.code} · ${truncateText(loc.name, 22)}`;
    parts.push(
      `<rect x="556" y="${ly - 10}" width="12" height="12" rx="2" fill="${loc.markerColor}"/>`,
      `<text x="574" y="${ly}" fill="${pal.text}" font-size="11.5" font-family="IBM Plex Sans, Arial, sans-serif">${escapeXml(label)}</text>`,
    );
  });

  parts.push(`</svg>`);
  return rasterizeSvgStringAtDpi(parts.join(''), width, height, targetWidthMm, dpi);
}

/**
 * 5. Matriz de diferencias Δ(Fila − Columna) para una variable en su unidad física original.
 */
export async function renderDifferenceMatrixForPdf(
  localities: BioclimLocalityRecord[],
  variableCode: string,
  matrix: (number | null)[][],
  targetWidthMm: number,
  dpi: PdfDpiOption,
): Promise<RenderedPdfImage> {
  const spec = SPEC_BY_CODE.get(variableCode) ?? BIOCLIM_VARIABLES[0];
  const pal = PRINT_PALETTE;

  let maxAbs = 0;
  for (const row of matrix) {
    for (const val of row) {
      if (val !== null && Math.abs(val) > maxAbs) maxAbs = Math.abs(val);
    }
  }
  const safeMax = maxAbs > 0 ? maxAbs : 1;

  const cellW = 72;
  const cellH = 36;
  const margin = { top: 80, right: 24, bottom: 28, left: 176 };
  const width = Math.max(560, margin.left + localities.length * cellW + margin.right);
  const height = margin.top + localities.length * cellH + margin.bottom;

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect x="0" y="0" width="${width}" height="${height}" fill="${pal.bg}"/>`,
    `<text x="${margin.left}" y="24" fill="${pal.text}" font-size="13.5" font-weight="600" font-family="IBM Plex Sans, Arial, sans-serif">${escapeXml(`Matriz de diferencias: ${spec.code} — ${spec.name} (${spec.unit})`)}</text>`,
    `<text x="${margin.left}" y="40" fill="${pal.muted}" font-size="10.5" font-family="IBM Plex Mono, Courier New, monospace">${escapeXml(`Celda = Fila − Columna (${spec.unit}) · ${dpi} DPI`)}</text>`,
  ];

  localities.forEach((colLoc, colIdx) => {
    parts.push(
      `<text x="${margin.left + colIdx * cellW + cellW / 2}" y="${margin.top - 10}" text-anchor="middle" fill="${pal.text}" font-size="10.5" font-weight="600" font-family="IBM Plex Mono, Courier New, monospace">${escapeXml(colLoc.code)}</text>`,
    );
  });

  localities.forEach((rowLoc, rIdx) => {
    const y = margin.top + rIdx * cellH;
    const rowLabel = `${rowLoc.code} · ${truncateText(rowLoc.name, 18)}`;

    parts.push(
      `<circle cx="18" cy="${y + cellH / 2}" r="4.5" fill="${rowLoc.markerColor}"/>`,
      `<text x="${margin.left - 10}" y="${y + cellH / 2 + 4}" text-anchor="end" fill="${pal.text}" font-size="11" font-family="IBM Plex Sans, Arial, sans-serif">${escapeXml(rowLabel)}</text>`,
    );

    matrix[rIdx].forEach((val, cIdx) => {
      const x = margin.left + cIdx * cellW;
      if (val === null) {
        parts.push(
          `<rect x="${x + 1}" y="${y + 1}" width="${cellW - 2}" height="${cellH - 2}" fill="${pal.cellEmpty}"/>`,
          `<text x="${x + cellW / 2}" y="${y + cellH / 2 + 4}" text-anchor="middle" fill="${pal.muted}" font-size="10" font-family="IBM Plex Mono, Courier New, monospace">ND</text>`,
        );
      } else {
        const [r, g, b] = divergingColor(val / safeMax);
        const txtColor = contrastTextColor(r, g, b);
        const prefix = val > 0 ? '+' : '';
        const fill = rIdx === cIdx ? pal.cellEmpty : `rgb(${r},${g},${b})`;
        const color = rIdx === cIdx ? pal.muted : txtColor;
        parts.push(
          `<rect x="${x + 1}" y="${y + 1}" width="${cellW - 2}" height="${cellH - 2}" fill="${fill}"/>`,
          `<text x="${x + cellW / 2}" y="${y + cellH / 2 + 4}" text-anchor="middle" fill="${color}" font-size="10.5" font-weight="${rIdx === cIdx ? 400 : 600}" font-family="IBM Plex Mono, Courier New, monospace">${prefix}${val.toFixed(spec.decimals)}</text>`,
        );
      }
    });
  });

  parts.push(`</svg>`);
  return rasterizeSvgStringAtDpi(parts.join(''), width, height, targetWidthMm, dpi);
}

/**
 * 6. Matriz de distancias bioclimáticas multivariadas para PDF.
 */
export async function renderDistanceMatrixForPdf(
  localities: BioclimLocalityRecord[],
  variableCodes: string[],
  matrix: DistanceMatrixCell[][],
  metric: DistanceMetric,
  methodLabel: string,
  targetWidthMm: number,
  dpi: PdfDpiOption,
): Promise<RenderedPdfImage> {
  const pal = PRINT_PALETTE;
  const metricLabel = metric === 'euclidean' ? 'Euclidiana' : 'Manhattan';

  let maxDist = 0;
  for (let i = 0; i < localities.length; i++) {
    for (let j = i + 1; j < localities.length; j++) {
      const d = matrix[i]?.[j]?.distance;
      if (d !== null && d !== undefined && d > maxDist) maxDist = d;
    }
  }
  const safeMax = maxDist > 0 ? maxDist : 1;

  const cellW = 72;
  const cellH = 36;
  const margin = { top: 80, right: 24, bottom: 28, left: 176 };
  const width = Math.max(560, margin.left + localities.length * cellW + margin.right);
  const height = margin.top + localities.length * cellH + margin.bottom;

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect x="0" y="0" width="${width}" height="${height}" fill="${pal.bg}"/>`,
    `<text x="${margin.left}" y="24" fill="${pal.text}" font-size="13.5" font-weight="600" font-family="IBM Plex Sans, Arial, sans-serif">${escapeXml(`Distancias bioclimáticas (${metricLabel}) — ${methodLabel}`)}</text>`,
    `<text x="${margin.left}" y="40" fill="${pal.muted}" font-size="10.5" font-family="IBM Plex Mono, Courier New, monospace">${escapeXml(`${variableCodes.length} variables · 0.000 indica perfiles idénticos · ${dpi} DPI`)}</text>`,
  ];

  localities.forEach((colLoc, colIdx) => {
    parts.push(
      `<text x="${margin.left + colIdx * cellW + cellW / 2}" y="${margin.top - 10}" text-anchor="middle" fill="${pal.text}" font-size="10.5" font-weight="600" font-family="IBM Plex Mono, Courier New, monospace">${escapeXml(colLoc.code)}</text>`,
    );
  });

  localities.forEach((rowLoc, rIdx) => {
    const y = margin.top + rIdx * cellH;
    const rowLabel = `${rowLoc.code} · ${truncateText(rowLoc.name, 18)}`;

    parts.push(
      `<circle cx="18" cy="${y + cellH / 2}" r="4.5" fill="${rowLoc.markerColor}"/>`,
      `<text x="${margin.left - 10}" y="${y + cellH / 2 + 4}" text-anchor="end" fill="${pal.text}" font-size="11" font-family="IBM Plex Sans, Arial, sans-serif">${escapeXml(rowLabel)}</text>`,
    );

    matrix[rIdx].forEach((cell, cIdx) => {
      const x = margin.left + cIdx * cellW;
      if (cell.distance === null) {
        parts.push(
          `<rect x="${x + 1}" y="${y + 1}" width="${cellW - 2}" height="${cellH - 2}" fill="${pal.cellEmpty}"/>`,
          `<text x="${x + cellW / 2}" y="${y + cellH / 2 + 4}" text-anchor="middle" fill="${pal.muted}" font-size="10" font-family="IBM Plex Mono, Courier New, monospace">ND</text>`,
        );
      } else {
        const [r, g, b] = sampleRampRgb('precip-blues', cell.distance / safeMax);
        const txtColor = contrastTextColor(r, g, b);
        const fill = rIdx === cIdx ? pal.cellEmpty : `rgb(${r},${g},${b})`;
        const color = rIdx === cIdx ? pal.muted : txtColor;
        parts.push(
          `<rect x="${x + 1}" y="${y + 1}" width="${cellW - 2}" height="${cellH - 2}" fill="${fill}"/>`,
          `<text x="${x + cellW / 2}" y="${y + cellH / 2 + 4}" text-anchor="middle" fill="${color}" font-size="10.5" font-weight="${rIdx === cIdx ? 400 : 600}" font-family="IBM Plex Mono, Courier New, monospace">${cell.distance.toFixed(3)}</text>`,
        );
      }
    });
  });

  parts.push(`</svg>`);
  return rasterizeSvgStringAtDpi(parts.join(''), width, height, targetWidthMm, dpi);
}
