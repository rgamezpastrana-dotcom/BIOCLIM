import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { BASEMAP_CONFIGS } from '../config/basemaps';
import {
  BIOCLIM_VARIABLES,
  HIGHLIGHTED_BIO_CODES,
  PLUVIOMETRIC_VARIABLES,
  THERMAL_VARIABLES,
} from '../config/worldclim';
import {
  CHELSA_DATASET_DOC_URL,
  CHELSA_PAPER_DOI_URL,
} from '../config/chelsa';
import type { BioclimBandReading } from '../types/bioclima';
import type {
  ComparisonPdfReportInput,
  PdfDpiOption,
  PointPdfReportInput,
  RenderedPdfImage,
  WorldClimChelsaComparisonPdfInput,
} from '../types/pdf';
import {
  computeBioclimaticDistanceMatrix,
  computeDifferenceMatrix,
  computeTransformedMatrix,
} from '../utils/bioclimStats';
import { decimalToDMS, formatDecimalCoord, latLngToUTM } from '../utils/geodesy';
import { WORLDCLIM_CHELSA_METHOD_WARNING } from '../utils/sourceComparisonUtils';
import {
  renderBarChartForPdf,
  renderDifferenceMatrixForPdf,
  renderDistanceMatrixForPdf,
  renderHeatmapForPdf,
  renderProfileChartForPdf,
  renderRadarChartForPdf,
} from '../utils/pdfFigureRenderer';
import {
  renderMultiLocalityMap,
  renderSinglePointLocationMap,
} from '../utils/pdfMapRenderer';

const PAGE_W = 210; // A4 portrait mm
const PAGE_H = 297;
const MARGIN_X = 14;
const CONTENT_W = PAGE_W - MARGIN_X * 2; // 182 mm
const MAX_BODY_Y = PAGE_H - 18;

const COLOR_TEAL: [number, number, number] = [15, 118, 110];
const COLOR_SLATE_900: [number, number, number] = [15, 23, 42];
const COLOR_SLATE_600: [number, number, number] = [71, 85, 105];
const COLOR_SLATE_200: [number, number, number] = [226, 232, 240];
const COLOR_SLATE_50: [number, number, number] = [248, 250, 252];

type JsPdfWithAutoTable = jsPDF & {
  lastAutoTable?: { finalY: number };
};

/**
 * Normaliza caracteres fuera del conjunto WinAnsi de Helvetica estándar en jsPDF
 * para evitar glifos corruptos en tablas y encabezados vectoriales.
 */
export function pdfSafeText(raw: string): string {
  return raw
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/\u2033/g, '"')
    .replace(/\u2032/g, "'")
    .replace(/\u0394/g, 'Delta ')
    .replace(/\u03C3/g, 'DE')
    .replace(/\u2192/g, '->')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ');
}

function getLastTableY(doc: jsPDF, fallbackY: number): number {
  const y = (doc as JsPdfWithAutoTable).lastAutoTable?.finalY;
  return typeof y === 'number' && Number.isFinite(y) ? y : fallbackY;
}

function formatGenerationTimestamp(): string {
  return new Date().toLocaleString('es-MX', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function drawDocumentHeader(
  doc: jsPDF,
  reportTitle: string,
  subtitle: string,
  dpi: PdfDpiOption,
): number {
  // Top scientific accent rule
  doc.setFillColor(...COLOR_TEAL);
  doc.rect(MARGIN_X, 11, CONTENT_W, 1.3, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(...COLOR_SLATE_900);
  doc.text(pdfSafeText('BIOCLIMA - Explorador de Variables Bioclimáticas'), MARGIN_X, 18.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...COLOR_TEAL);
  doc.text(pdfSafeText(reportTitle), MARGIN_X, 23.5);

  doc.setFontSize(8);
  doc.setTextColor(...COLOR_SLATE_600);
  doc.text(pdfSafeText(subtitle), MARGIN_X, 27.8);

  // Right-aligned metadata
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...COLOR_SLATE_600);
  doc.text(pdfSafeText(`Generado: ${formatGenerationTimestamp()}`), PAGE_W - MARGIN_X, 18.5, {
    align: 'right',
  });
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...COLOR_SLATE_900);
  doc.text(pdfSafeText(`Resolución gráfica: ${dpi} DPI`), PAGE_W - MARGIN_X, 23.5, {
    align: 'right',
  });

  doc.setDrawColor(...COLOR_SLATE_200);
  doc.setLineWidth(0.3);
  doc.line(MARGIN_X, 30.5, PAGE_W - MARGIN_X, 30.5);

  return 35;
}

function drawSectionHeading(doc: jsPDF, title: string, y: number): number {
  let cursorY = y;
  if (cursorY > MAX_BODY_Y - 24) {
    doc.addPage();
    cursorY = 18;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...COLOR_SLATE_900);
  doc.text(pdfSafeText(title), MARGIN_X, cursorY);

  doc.setDrawColor(...COLOR_TEAL);
  doc.setLineWidth(0.35);
  doc.line(MARGIN_X, cursorY + 1.5, MARGIN_X + 36, cursorY + 1.5);

  return cursorY + 5.5;
}

function addFigureWithCaption(
  doc: jsPDF,
  image: RenderedPdfImage,
  caption: string,
  y: number,
  maxHeightMm = 122,
): number {
  let drawW = Math.min(CONTENT_W, image.widthMm);
  let drawH = (image.heightMm / Math.max(0.1, image.widthMm)) * drawW;

  if (drawH > maxHeightMm) {
    const ratio = maxHeightMm / drawH;
    drawH = maxHeightMm;
    drawW = drawW * ratio;
  }

  const captionLines = doc.splitTextToSize(pdfSafeText(caption), CONTENT_W) as string[];
  const captionH = captionLines.length * 3.6 + 3;
  const totalNeeded = drawH + captionH + 5;

  let cursorY = y;
  if (cursorY + totalNeeded > MAX_BODY_Y) {
    doc.addPage();
    cursorY = 18;
  }

  const offsetX = MARGIN_X + (CONTENT_W - drawW) / 2;

  doc.setDrawColor(...COLOR_SLATE_200);
  doc.setLineWidth(0.25);
  doc.addImage(
    image.dataUrl,
    image.format,
    offsetX,
    cursorY,
    drawW,
    drawH,
    undefined,
    'FAST',
  );
  doc.rect(offsetX, cursorY, drawW, drawH);

  cursorY += drawH + 4;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...COLOR_SLATE_600);
  doc.text(captionLines, MARGIN_X, cursorY);

  return cursorY + captionLines.length * 3.6 + 3.5;
}

function applyFootersToAllPages(doc: jsPDF, dpi: PdfDpiOption, sourceNote: string): void {
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(...COLOR_SLATE_200);
    doc.setLineWidth(0.25);
    doc.line(MARGIN_X, PAGE_H - 13, PAGE_W - MARGIN_X, PAGE_H - 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...COLOR_SLATE_600);
    doc.text(
      pdfSafeText(`BIOCLIMA · ${sourceNote} · WGS 84 (EPSG:4326) · ${dpi} DPI`),
      MARGIN_X,
      PAGE_H - 8.5,
    );
    doc.text(pdfSafeText(`Página ${i} de ${totalPages}`), PAGE_W - MARGIN_X, PAGE_H - 8.5, {
      align: 'right',
    });
  }
}

function formatBandReadingValue(reading: BioclimBandReading): string {
  if (reading.status === 'nodata' || reading.value === null) return 'NoData';
  return reading.value.toFixed(reading.spec.decimals);
}

function formatBandReadingStatus(reading: BioclimBandReading): string {
  if (reading.status === 'nodata') return 'NoData';
  if (reading.status === 'zero') return 'Cero real (0)';
  return 'Válido';
}

function sanitizeFileSegment(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 36);
}

/**
 * Genera y descarga el informe PDF de consulta puntual con tabla de valores BIO1–BIO19
 * y mapa cartográfico de ubicación renderizado a 300 o 600 DPI reales.
 */
export async function generatePointBioclimPdf(input: PointPdfReportInput): Promise<void> {
  const { selectedLocation, pointResult, diagnostics, basemap, viewportZoom, dpi, onProgress } =
    input;

  onProgress?.(`Renderizando mapa de ubicación a ${dpi} DPI...`);
  const mapImage = await renderSinglePointLocationMap({
    point: selectedLocation.coordinates,
    pixel: pointResult.pixel,
    basemap,
    viewportZoom,
    widthMm: CONTENT_W,
    heightMm: 94,
    dpi,
  });

  onProgress?.('Maquetando documento PDF...');
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const dms = decimalToDMS(selectedLocation.coordinates);
  const utm = latLngToUTM(selectedLocation.coordinates);
  const localityTitle =
    selectedLocation.locality?.primaryName ||
    `Punto (${formatDecimalCoord(selectedLocation.coordinates.lat, 4)}, ${formatDecimalCoord(
      selectedLocation.coordinates.lng,
      4,
    )})`;

  let y = drawDocumentHeader(
    doc,
    'Informe de caracterización bioclimática por punto',
    diagnostics
      ? `${diagnostics.datasetName} (${diagnostics.period}) · Resolución ${diagnostics.resolutionArcSec}" (~${diagnostics.approxResolutionKm.toFixed(1)} km)`
      : 'Georreferencia cartográfica WGS 84 (sin archivo ráster WorldClim cargado)',
    dpi,
  );

  // 1. Tabla resumen de georreferencia y contexto
  const metaRows: [string, string, string, string][] = [
    [
      'Localidad / referencia',
      pdfSafeText(selectedLocation.locality?.displayName || localityTitle),
      'Coordenadas WGS 84',
      pdfSafeText(
        `${formatDecimalCoord(selectedLocation.coordinates.lat, 6)}°, ${formatDecimalCoord(
          selectedLocation.coordinates.lng,
          6,
        )}°`,
      ),
    ],
    [
      'Formato GMS',
      pdfSafeText(`${dms.formattedLat} / ${dms.formattedLng}`),
      'Proyección UTM',
      utm
        ? pdfSafeText(
            `Zona ${utm.zone}${utm.band} · ${utm.easting.toFixed(1)} m E, ${utm.northing.toFixed(
              1,
            )} m N`,
          )
        : 'Fuera de rango UTM (80° S - 84° N)',
    ],
    [
      'Mapa base',
      pdfSafeText(`${BASEMAP_CONFIGS[basemap].name} (${BASEMAP_CONFIGS[basemap].provider})`),
      'Fuente climática',
      diagnostics
        ? pdfSafeText(`${diagnostics.sourceName} (${diagnostics.period})`)
        : 'Sin fuente GeoTIFF cargada',
    ],
  ];

  if (pointResult.pixel) {
    metaRows.push([
      'Centro del píxel',
      pdfSafeText(
        `${formatDecimalCoord(pointResult.pixel.center.lat, 6)}°, ${formatDecimalCoord(
          pointResult.pixel.center.lng,
          6,
        )}° (Col ${pointResult.pixel.col}, Fila ${pointResult.pixel.row})`,
      ),
      'Extensión del píxel',
      pdfSafeText(
        `${pointResult.pixel.approxWidthKm.toFixed(2)} × ${pointResult.pixel.approxHeightKm.toFixed(
          2,
        )} km (sin interpolación)`,
      ),
    ]);
  }

  autoTable(doc, {
    startY: y,
    margin: { left: MARGIN_X, right: MARGIN_X },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.8,
      cellPadding: 2.1,
      textColor: COLOR_SLATE_900,
      lineColor: COLOR_SLATE_200,
      lineWidth: 0.2,
    },
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: COLOR_SLATE_50, cellWidth: 31, textColor: COLOR_SLATE_600 },
      1: { cellWidth: 62 },
      2: { fontStyle: 'bold', fillColor: COLOR_SLATE_50, cellWidth: 31, textColor: COLOR_SLATE_600 },
      3: { cellWidth: 58 },
    },
    body: metaRows,
  });

  y = getLastTableY(doc, y) + 5.5;

  // 2. Mapa cartográfico de ubicación a 300 / 600 DPI
  y = drawSectionHeading(doc, '1. Mapa de ubicación geográfica', y);
  const pixelNote = pointResult.pixel
    ? ` El recuadro discontinuo delimita la celda ráster (~1 km) consultada en ${diagnostics?.datasetName || 'la fuente bioclimática'}.`
    : '';
  y = addFigureWithCaption(
    doc,
    mapImage,
    `Figura 1. Ubicación del punto seleccionado (${formatDecimalCoord(
      selectedLocation.coordinates.lat,
      5,
    )}°, ${formatDecimalCoord(
      selectedLocation.coordinates.lng,
      5,
    )}°) sobre cartografía ${BASEMAP_CONFIGS[basemap].name}.${pixelNote} Imagen renderizada a ${dpi} DPI (${mapImage.widthPx} × ${mapImage.heightPx} px).`,
    y,
    98,
  );

  // 3. Resultados bioclimáticos
  if (pointResult.status === 'ok' && pointResult.readings.length > 0) {
    const readingByCode = new Map(pointResult.readings.map((r) => [r.spec.code, r]));
    const highlighted = HIGHLIGHTED_BIO_CODES.map((code) => readingByCode.get(code)).filter(
      (r): r is BioclimBandReading => Boolean(r),
    );

    y = drawSectionHeading(doc, '2. Indicadores bioclimáticos clave', y);

    autoTable(doc, {
      startY: y,
      margin: { left: MARGIN_X, right: MARGIN_X },
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 8,
        cellPadding: 2.2,
        textColor: COLOR_SLATE_900,
        lineColor: COLOR_SLATE_200,
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: COLOR_TEAL,
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 7.8,
      },
      head: [
        highlighted.map((r) => pdfSafeText(`${r.spec.code} (${r.spec.unit})`)),
      ],
      body: [
        highlighted.map((r) =>
          pdfSafeText(
            r.status === 'nodata'
              ? 'NoData'
              : `${formatBandReadingValue(r)} ${r.spec.unit}${r.status === 'zero' ? ' (0 real)' : ''}`,
          ),
        ),
        highlighted.map((r) => pdfSafeText(r.spec.shortLabel)),
      ],
      didParseCell: (hookData) => {
        if (hookData.section === 'body' && hookData.row.index === 0) {
          hookData.cell.styles.fontStyle = 'bold';
          hookData.cell.styles.fontSize = 9;
          hookData.cell.styles.halign = 'center';
        } else if (hookData.section === 'body' && hookData.row.index === 1) {
          hookData.cell.styles.fontSize = 6.8;
          hookData.cell.styles.textColor = COLOR_SLATE_600;
          hookData.cell.styles.halign = 'center';
        } else if (hookData.section === 'head') {
          hookData.cell.styles.halign = 'center';
        }
      },
    });

    y = getLastTableY(doc, y) + 6;

    // Force page 2 cleanly so the full 19-variable thermal + pluviometric tables read together
    doc.addPage();
    y = 18;

    const thermalReadings = THERMAL_VARIABLES.map((v) => readingByCode.get(v.code)).filter(
      (r): r is BioclimBandReading => Boolean(r),
    );
    const pluviometricReadings = PLUVIOMETRIC_VARIABLES.map((v) =>
      readingByCode.get(v.code),
    ).filter((r): r is BioclimBandReading => Boolean(r));

    y = drawSectionHeading(doc, '3. Tabla de variables térmicas (BIO1-BIO11)', y);
    autoTable(doc, {
      startY: y,
      margin: { left: MARGIN_X, right: MARGIN_X },
      theme: 'striped',
      styles: {
        font: 'helvetica',
        fontSize: 7.6,
        cellPadding: 1.9,
        textColor: COLOR_SLATE_900,
        lineColor: COLOR_SLATE_200,
        lineWidth: 0.15,
      },
      headStyles: {
        fillColor: COLOR_SLATE_900,
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 7.6,
      },
      alternateRowStyles: {
        fillColor: COLOR_SLATE_50,
      },
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: 15 },
        1: { cellWidth: 46 },
        2: { halign: 'right', fontStyle: 'bold', cellWidth: 18 },
        3: { halign: 'center', cellWidth: 15 },
        4: { halign: 'center', cellWidth: 20 },
        5: { cellWidth: 68, textColor: COLOR_SLATE_600, fontSize: 7.1 },
      },
      head: [['Código', 'Variable bioclimática', 'Valor', 'Unidad', 'Estado', 'Descripción']],
      body: thermalReadings.map((r) => [
        r.spec.code,
        pdfSafeText(r.spec.name),
        pdfSafeText(formatBandReadingValue(r)),
        pdfSafeText(r.spec.unit),
        pdfSafeText(formatBandReadingStatus(r)),
        pdfSafeText(r.spec.description),
      ]),
    });

    y = getLastTableY(doc, y) + 6;
    y = drawSectionHeading(doc, '4. Tabla de variables pluviométricas (BIO12-BIO19)', y);

    autoTable(doc, {
      startY: y,
      margin: { left: MARGIN_X, right: MARGIN_X },
      theme: 'striped',
      styles: {
        font: 'helvetica',
        fontSize: 7.6,
        cellPadding: 1.9,
        textColor: COLOR_SLATE_900,
        lineColor: COLOR_SLATE_200,
        lineWidth: 0.15,
      },
      headStyles: {
        fillColor: COLOR_TEAL,
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 7.6,
      },
      alternateRowStyles: {
        fillColor: COLOR_SLATE_50,
      },
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: 15 },
        1: { cellWidth: 46 },
        2: { halign: 'right', fontStyle: 'bold', cellWidth: 18 },
        3: { halign: 'center', cellWidth: 15 },
        4: { halign: 'center', cellWidth: 20 },
        5: { cellWidth: 68, textColor: COLOR_SLATE_600, fontSize: 7.1 },
      },
      head: [['Código', 'Variable bioclimática', 'Valor', 'Unidad', 'Estado', 'Descripción']],
      body: pluviometricReadings.map((r) => [
        r.spec.code,
        pdfSafeText(r.spec.name),
        pdfSafeText(formatBandReadingValue(r)),
        pdfSafeText(r.spec.unit),
        pdfSafeText(formatBandReadingStatus(r)),
        pdfSafeText(r.spec.description),
      ]),
    });

    y = getLastTableY(doc, y) + 6;

    if (diagnostics) {
      y = drawSectionHeading(doc, '5. Diagnóstico técnico de la fuente', y);
      autoTable(doc, {
        startY: y,
        margin: { left: MARGIN_X, right: MARGIN_X },
        theme: 'grid',
        styles: {
          font: 'helvetica',
          fontSize: 7.5,
          cellPadding: 1.8,
          textColor: COLOR_SLATE_900,
          lineColor: COLOR_SLATE_200,
          lineWidth: 0.15,
        },
        columnStyles: {
          0: { fontStyle: 'bold', fillColor: COLOR_SLATE_50, cellWidth: 38, textColor: COLOR_SLATE_600 },
          1: { cellWidth: 53 },
          2: { fontStyle: 'bold', fillColor: COLOR_SLATE_50, cellWidth: 38, textColor: COLOR_SLATE_600 },
          3: { cellWidth: 53 },
        },
        body: [
          [
            'Sistema de referencia',
            pdfSafeText(`${diagnostics.crsCode} (${diagnostics.crsName})`),
            'Dimensiones / bandas',
            pdfSafeText(`${diagnostics.width} × ${diagnostics.height} px · ${diagnostics.bandCount} bandas`),
          ],
          [
            'Formato de muestra',
            pdfSafeText(diagnostics.sampleFormatLabel),
            'Escala aplicada',
            pdfSafeText(diagnostics.scaleInfo.note),
          ],
          [
            'Definición NoData',
            pdfSafeText(diagnostics.noDataDescriptor),
            'Lectura puntual',
            pdfSafeText(
              `${pointResult.validCount + pointResult.zeroCount} con registro · ${pointResult.zeroCount} cero real · ${pointResult.noDataCount} NoData`,
            ),
          ],
        ],
      });
    }
  } else {
    y = drawSectionHeading(doc, '2. Estado de la extracción bioclimática', y);
    const activeDatasetLabel = diagnostics?.datasetName || 'la fuente bioclimática';
    const statusDescription =
      pointResult.status === 'no-source'
        ? 'No se cargó un archivo GeoTIFF al momento de exportar este informe. El reporte incluye únicamente la georreferencia y el mapa de ubicación.'
        : pointResult.status === 'out-of-bounds'
          ? 'El punto seleccionado se ubica fuera de la extensión geográfica de la fuente ráster activa. No se aplicaron extrapolaciones ni estimaciones.'
          : pointResult.status === 'all-nodata'
            ? `El píxel correspondiente se encuentra enmascarado (NoData en las 19 bandas) dentro de ${activeDatasetLabel}.`
            : pointResult.errorMessage ||
              'No hay valores bioclimáticos disponibles para las coordenadas seleccionadas.';

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...COLOR_SLATE_600);
    const lines = doc.splitTextToSize(pdfSafeText(statusDescription), CONTENT_W) as string[];
    doc.text(lines, MARGIN_X, y + 2);
  }

  applyFootersToAllPages(
    doc,
    dpi,
    diagnostics ? `${diagnostics.datasetName} (${diagnostics.period})` : 'Consulta cartográfica',
  );

  const safeLat = selectedLocation.coordinates.lat.toFixed(4).replace('-', 'S');
  const safeLng = selectedLocation.coordinates.lng.toFixed(4).replace('-', 'O');
  const nameSlug = selectedLocation.locality?.primaryName
    ? `_${sanitizeFileSegment(selectedLocation.locality.primaryName)}`
    : '';
  doc.save(`BIOCLIMA_punto${nameSlug}_${safeLat}_${safeLng}_${dpi}dpi.pdf`);
}

/**
 * Genera y descarga el informe PDF completo de comparación bioclimática entre múltiples
 * localidades, incluyendo mapa de distribución, tablas comparativas (valores originales y
 * transformados) y todas las figuras analíticas renderizadas a 300 o 600 DPI reales.
 */
export async function generateComparisonBioclimPdf(
  input: ComparisonPdfReportInput,
): Promise<void> {
  const {
    localities,
    selectedVariableCodes,
    normalization,
    distanceMetric,
    singleVariableCode,
    basemap,
    dpi,
    onProgress,
  } = input;

  if (localities.length === 0) {
    throw new Error('No hay localidades cargadas para generar el informe comparativo.');
  }

  const selectedVars = BIOCLIM_VARIABLES.filter((v) => selectedVariableCodes.includes(v.code));
  const effectiveSingleCode = selectedVariableCodes.includes(singleVariableCode)
    ? singleVariableCode
    : selectedVariableCodes[0] ?? 'BIO1';
  const singleSpec =
    BIOCLIM_VARIABLES.find((v) => v.code === effectiveSingleCode) ?? BIOCLIM_VARIABLES[0];

  const transformed = computeTransformedMatrix(localities, selectedVariableCodes, normalization);
  const differenceMatrix = computeDifferenceMatrix(localities, effectiveSingleCode);
  const distanceMatrix = computeBioclimaticDistanceMatrix(
    localities,
    selectedVariableCodes,
    transformed,
    distanceMetric,
  );

  const methodLabel =
    normalization === 'minmax'
      ? 'Normalización Min-Max [0, 1]'
      : 'Estandarización por puntuaciones Z';
  const metricLabel = distanceMetric === 'euclidean' ? 'Euclidiana' : 'Manhattan';

  // Render high-DPI figures sequentially so memory stays low even at 600 DPI
  onProgress?.(`Renderizando mapa de localidades a ${dpi} DPI...`);
  const mapImage = await renderMultiLocalityMap({
    localities,
    basemap,
    widthMm: CONTENT_W,
    heightMm: 92,
    dpi,
  });

  onProgress?.(`Renderizando gráfico de barras (${effectiveSingleCode}) a ${dpi} DPI...`);
  const barImage = await renderBarChartForPdf(localities, effectiveSingleCode, CONTENT_W, dpi);

  onProgress?.(`Renderizando perfiles bioclimáticos a ${dpi} DPI...`);
  const profileImage = await renderProfileChartForPdf(
    localities,
    selectedVariableCodes,
    transformed,
    CONTENT_W,
    dpi,
  );

  onProgress?.(`Renderizando matriz de calor a ${dpi} DPI...`);
  const heatmapImage = await renderHeatmapForPdf(
    localities,
    selectedVariableCodes,
    transformed,
    CONTENT_W,
    dpi,
  );

  let radarImage: RenderedPdfImage | null = null;
  if (selectedVariableCodes.length >= 3) {
    onProgress?.(`Renderizando diagrama de radar a ${dpi} DPI...`);
    radarImage = await renderRadarChartForPdf(
      localities,
      selectedVariableCodes,
      transformed,
      CONTENT_W,
      dpi,
    );
  }

  onProgress?.(`Renderizando matrices de diferencias y distancias a ${dpi} DPI...`);
  const diffImage = await renderDifferenceMatrixForPdf(
    localities,
    effectiveSingleCode,
    differenceMatrix,
    CONTENT_W,
    dpi,
  );
  const distImage = await renderDistanceMatrixForPdf(
    localities,
    selectedVariableCodes,
    distanceMatrix,
    distanceMetric,
    methodLabel,
    CONTENT_W,
    dpi,
  );

  onProgress?.('Ensamblando informe PDF comparativo...');
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const primaryDataset = localities[0]?.datasetName || 'WorldClim 2.1';
  const primaryPeriod = localities[0]?.climatePeriod || '1970-2000';

  let y = drawDocumentHeader(
    doc,
    'Informe comparativo bioclimático de localidades',
    `${localities.length} localidades · ${selectedVars.length}/19 variables · ${methodLabel} · Distancia ${metricLabel}`,
    dpi,
  );

  // 1. Catálogo de localidades comparadas
  y = drawSectionHeading(doc, '1. Catálogo de localidades comparadas', y);
  autoTable(doc, {
    startY: y,
    margin: { left: MARGIN_X, right: MARGIN_X },
    theme: 'striped',
    styles: {
      font: 'helvetica',
      fontSize: 7.5,
      cellPadding: 1.8,
      textColor: COLOR_SLATE_900,
      lineColor: COLOR_SLATE_200,
      lineWidth: 0.15,
    },
    headStyles: {
      fillColor: COLOR_SLATE_900,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5,
    },
    alternateRowStyles: { fillColor: COLOR_SLATE_50 },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 14 },
      1: { cellWidth: 46 },
      2: { halign: 'right', cellWidth: 22 },
      3: { halign: 'right', cellWidth: 22 },
      4: { halign: 'right', cellWidth: 36 },
      5: { cellWidth: 42, fontSize: 7 },
    },
    head: [['Código', 'Localidad', 'Latitud (°)', 'Longitud (°)', 'Centro píxel (°)', 'Fuente y periodo']],
    body: localities.map((loc) => [
      pdfSafeText(loc.code),
      pdfSafeText(loc.name),
      formatDecimalCoord(loc.coordinates.lat, 5),
      formatDecimalCoord(loc.coordinates.lng, 5),
      loc.pixelCenter
        ? `${formatDecimalCoord(loc.pixelCenter.lat, 4)}, ${formatDecimalCoord(loc.pixelCenter.lng, 4)}`
        : '-',
      pdfSafeText(`${loc.datasetName} (${loc.climatePeriod})`),
    ]),
  });

  y = getLastTableY(doc, y) + 6;

  // 2. Mapa de distribución espacial de las localidades
  y = drawSectionHeading(doc, '2. Distribución espacial de las localidades', y);
  y = addFigureWithCaption(
    doc,
    mapImage,
    `Figura 1. Ubicación geográfica de las ${localities.length} localidades analizadas sobre cartografía ${BASEMAP_CONFIGS[basemap].name}. Imagen renderizada a ${dpi} DPI (${mapImage.widthPx} × ${mapImage.heightPx} px).`,
    y,
    96,
  );

  // 3. Tabla comparativa de valores originales (dividida en bloques si > 5 localidades)
  doc.addPage();
  y = 18;
  y = drawSectionHeading(doc, '3. Tabla comparativa de variables bioclimáticas (valores originales)', y);

  const chunkSize = 5;
  for (let start = 0; start < localities.length; start += chunkSize) {
    const chunk = localities.slice(start, start + chunkSize);
    const isMultiChunk = localities.length > chunkSize;
    if (isMultiChunk && start > 0) {
      y += 4;
      if (y > MAX_BODY_Y - 35) {
        doc.addPage();
        y = 18;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(...COLOR_SLATE_600);
      doc.text(
        pdfSafeText(
          `Bloque de localidades ${chunk[0].code} a ${chunk[chunk.length - 1].code} (continuación)`,
        ),
        MARGIN_X,
        y,
      );
      y += 3;
    }

    autoTable(doc, {
      startY: y,
      margin: { left: MARGIN_X, right: MARGIN_X },
      theme: 'striped',
      styles: {
        font: 'helvetica',
        fontSize: 7.2,
        cellPadding: 1.6,
        textColor: COLOR_SLATE_900,
        lineColor: COLOR_SLATE_200,
        lineWidth: 0.15,
      },
      headStyles: {
        fillColor: COLOR_TEAL,
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 7.1,
      },
      alternateRowStyles: { fillColor: COLOR_SLATE_50 },
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: 14 },
        1: { cellWidth: 44 },
        2: { halign: 'center', cellWidth: 13 },
      },
      head: [
        [
          'Cód.',
          'Variable',
          'Unidad',
          ...chunk.map((l) => pdfSafeText(l.code)),
          'Mín / Máx',
        ],
      ],
      body: selectedVars.map((spec) => {
        const stats = transformed.variableStats[spec.code];
        return [
          spec.code,
          pdfSafeText(spec.shortLabel),
          pdfSafeText(spec.unit),
          ...chunk.map((loc) => {
            const rv = loc.values[spec.code];
            return rv === null || rv === undefined ? 'NoData' : rv.toFixed(spec.decimals);
          }),
          stats && stats.min !== null && stats.max !== null
            ? `${stats.min.toFixed(spec.decimals)} / ${stats.max.toFixed(spec.decimals)}`
            : '-',
        ];
      }),
      didParseCell: (hookData) => {
        if (hookData.column.index >= 3) {
          hookData.cell.styles.halign = 'right';
        }
      },
    });
    y = getLastTableY(doc, y) + 4;
  }

  // 4. Tabla de valores en escala multivariada común (normalizados o Z)
  if (y > MAX_BODY_Y - 55) {
    doc.addPage();
    y = 18;
  } else {
    y += 3;
  }
  y = drawSectionHeading(doc, `4. Valores en escala multivariada común (${methodLabel})`, y);

  for (let start = 0; start < localities.length; start += chunkSize) {
    const chunk = localities.slice(start, start + chunkSize);
    autoTable(doc, {
      startY: y,
      margin: { left: MARGIN_X, right: MARGIN_X },
      theme: 'striped',
      styles: {
        font: 'helvetica',
        fontSize: 7.2,
        cellPadding: 1.5,
        textColor: COLOR_SLATE_900,
        lineColor: COLOR_SLATE_200,
        lineWidth: 0.15,
      },
      headStyles: {
        fillColor: COLOR_SLATE_900,
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 7.1,
      },
      alternateRowStyles: { fillColor: COLOR_SLATE_50 },
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: 14 },
        1: { cellWidth: 48 },
        2: { halign: 'center', cellWidth: 15 },
      },
      head: [
        [
          'Cód.',
          'Variable',
          'Escala',
          ...chunk.map((l) => pdfSafeText(l.code)),
        ],
      ],
      body: selectedVars.map((spec) => [
        spec.code,
        pdfSafeText(spec.shortLabel),
        normalization === 'minmax' ? '[0, 1]' : 'Z',
        ...chunk.map((loc) => {
          const tv = transformed.valuesByLocality[loc.id]?.[spec.code];
          return tv === null || tv === undefined ? 'NoData' : tv.toFixed(3);
        }),
      ]),
      didParseCell: (hookData) => {
        if (hookData.column.index >= 3) {
          hookData.cell.styles.halign = 'right';
        }
      },
    });
    y = getLastTableY(doc, y) + 4;
  }

  // 5. Figuras y gráficos comparativos a 300 / 600 DPI
  doc.addPage();
  y = 18;
  y = drawSectionHeading(doc, `5. Gráficos y figuras comparativas (${dpi} DPI)`, y);

  let figNum = 2;

  y = addFigureWithCaption(
    doc,
    barImage,
    `Figura ${figNum++}. Comparación por barras de ${singleSpec.code} (${singleSpec.name}) en escala física común (${singleSpec.unit}) · ${dpi} DPI.`,
    y,
    108,
  );

  y = addFigureWithCaption(
    doc,
    profileImage,
    `Figura ${figNum++}. Perfiles bioclimáticos comparados sobre ${selectedVars.length} variables bajo ${methodLabel} · ${dpi} DPI.`,
    y,
    112,
  );

  y = addFigureWithCaption(
    doc,
    heatmapImage,
    `Figura ${figNum++}. Matriz de calor bioclimática (${localities.length} localidades × ${selectedVars.length} variables) bajo ${methodLabel} · ${dpi} DPI.`,
    y,
    114,
  );

  if (radarImage) {
    y = addFigureWithCaption(
      doc,
      radarImage,
      `Figura ${figNum++}. Diagrama de radar bioclimático (${selectedVars.length} ejes) con valores adimensionales bajo ${methodLabel} · ${dpi} DPI.`,
      y,
      118,
    );
  }

  y = addFigureWithCaption(
    doc,
    diffImage,
    `Figura ${figNum++}. Matriz de diferencias directas (Fila - Columna) para ${singleSpec.code} (${singleSpec.name}) en ${singleSpec.unit} · ${dpi} DPI.`,
    y,
    112,
  );

  y = addFigureWithCaption(
    doc,
    distImage,
    `Figura ${figNum++}. Matriz de distancias bioclimáticas multivariadas (${metricLabel}) calculada sobre ${selectedVars.length} variables bajo ${methodLabel} · ${dpi} DPI.`,
    y,
    112,
  );

  // Resumen de pares más similar / más disímil + Tabla numérica de distancias
  let minPair: { a: string; b: string; d: number } | null = null;
  let maxPair: { a: string; b: string; d: number } | null = null;
  for (let i = 0; i < localities.length; i++) {
    for (let j = i + 1; j < localities.length; j++) {
      const d = distanceMatrix[i]?.[j]?.distance;
      if (d === null || d === undefined) continue;
      if (!minPair || d < minPair.d) {
        minPair = { a: `${localities[i].code} (${localities[i].name})`, b: `${localities[j].code} (${localities[j].name})`, d };
      }
      if (!maxPair || d > maxPair.d) {
        maxPair = { a: `${localities[i].code} (${localities[i].name})`, b: `${localities[j].code} (${localities[j].name})`, d };
      }
    }
  }

  if (minPair && maxPair) {
    if (y > MAX_BODY_Y - 38) {
      doc.addPage();
      y = 18;
    }
    y = drawSectionHeading(doc, `6. Síntesis de distancias bioclimáticas (${metricLabel})`, y);

    autoTable(doc, {
      startY: y,
      margin: { left: MARGIN_X, right: MARGIN_X },
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.8,
        cellPadding: 2,
        textColor: COLOR_SLATE_900,
        lineColor: COLOR_SLATE_200,
        lineWidth: 0.15,
      },
      columnStyles: {
        0: { fontStyle: 'bold', fillColor: COLOR_SLATE_50, cellWidth: 42, textColor: COLOR_SLATE_600 },
        1: { cellWidth: 112 },
        2: { halign: 'right', fontStyle: 'bold', cellWidth: 28 },
      },
      body: [
        ['Par más similar', pdfSafeText(`${minPair.a} <-> ${minPair.b}`), minPair.d.toFixed(4)],
        ['Par más disímil', pdfSafeText(`${maxPair.a} <-> ${maxPair.b}`), maxPair.d.toFixed(4)],
      ],
    });
  }

  applyFootersToAllPages(doc, dpi, `${primaryDataset} (${primaryPeriod})`);

  doc.save(`BIOCLIMA_comparacion_${localities.length}loc_${dpi}dpi.pdf`);
}

/**
 * Genera y descarga el informe PDF comparativo WorldClim 2.1 (1970-2000) vs CHELSA 2.1 (1981-2010)
 * en una misma coordenada geográfica, con mapa de ubicación a 300 o 600 DPI, tabla homologada de
 * las 19 variables BIO y advertencia metodológica obligatoria.
 */
export async function generateWorldClimChelsaComparisonPdf(
  input: WorldClimChelsaComparisonPdfInput,
): Promise<void> {
  const {
    selectedLocation,
    rows,
    worldclimDiagnostics,
    chelsaDiagnostics,
    pixel,
    basemap,
    viewportZoom,
    dpi,
    onProgress,
  } = input;

  onProgress?.(`Renderizando mapa de ubicación a ${dpi} DPI...`);
  const mapImage = await renderSinglePointLocationMap({
    point: selectedLocation.coordinates,
    pixel,
    basemap,
    viewportZoom,
    widthMm: CONTENT_W,
    heightMm: 86,
    dpi,
  });

  onProgress?.('Maquetando informe comparativo WorldClim–CHELSA...');
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const dms = decimalToDMS(selectedLocation.coordinates);
  const utm = latLngToUTM(selectedLocation.coordinates);
  const localityTitle =
    selectedLocation.locality?.primaryName ||
    `Punto (${formatDecimalCoord(selectedLocation.coordinates.lat, 4)}, ${formatDecimalCoord(
      selectedLocation.coordinates.lng,
      4,
    )})`;

  let y = drawDocumentHeader(
    doc,
    'Comparación bioclimática en un mismo punto: WorldClim 2.1 vs CHELSA 2.1',
    'Contraste homologado (BIO1-BIO19) · WorldClim 2.1 (1970-2000) y CHELSA 2.1 (1981-2010) · 30"',
    dpi,
  );

  // 1. Resumen de coordenada y fuentes
  autoTable(doc, {
    startY: y,
    margin: { left: MARGIN_X, right: MARGIN_X },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.6,
      cellPadding: 1.9,
      textColor: COLOR_SLATE_900,
      lineColor: COLOR_SLATE_200,
      lineWidth: 0.2,
    },
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: COLOR_SLATE_50, cellWidth: 32, textColor: COLOR_SLATE_600 },
      1: { cellWidth: 60 },
      2: { fontStyle: 'bold', fillColor: COLOR_SLATE_50, cellWidth: 32, textColor: COLOR_SLATE_600 },
      3: { cellWidth: 58 },
    },
    body: [
      [
        'Localidad / punto',
        pdfSafeText(selectedLocation.locality?.displayName || localityTitle),
        'Coordenadas WGS 84',
        pdfSafeText(
          `${formatDecimalCoord(selectedLocation.coordinates.lat, 6)}°, ${formatDecimalCoord(
            selectedLocation.coordinates.lng,
            6,
          )}°`,
        ),
      ],
      [
        'Formato GMS',
        pdfSafeText(`${dms.formattedLat} / ${dms.formattedLng}`),
        'Proyección UTM',
        utm
          ? pdfSafeText(
              `Zona ${utm.zone}${utm.band} · ${utm.easting.toFixed(1)} m E, ${utm.northing.toFixed(1)} m N`,
            )
          : 'Fuera de rango UTM',
      ],
      [
        'WorldClim 2.1',
        pdfSafeText(
          worldclimDiagnostics
            ? `${worldclimDiagnostics.sourceName} (${worldclimDiagnostics.period})`
            : 'Sin archivo WorldClim 2.1 cargado',
        ),
        'CHELSA 2.1',
        pdfSafeText(
          chelsaDiagnostics
            ? `${chelsaDiagnostics.sourceName} (${chelsaDiagnostics.period})`
            : 'CHELSA 2.1 COG (1981-2010)',
        ),
      ],
    ],
  });

  y = getLastTableY(doc, y) + 4.5;

  // Advertencia metodológica destacada
  const warningLines = doc.splitTextToSize(
    pdfSafeText(WORLDCLIM_CHELSA_METHOD_WARNING),
    CONTENT_W - 6,
  ) as string[];
  const warnBoxH = warningLines.length * 3.5 + 5;
  doc.setFillColor(255, 251, 235);
  doc.setDrawColor(217, 119, 6);
  doc.setLineWidth(0.3);
  doc.rect(MARGIN_X, y, CONTENT_W, warnBoxH, 'FD');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(120, 53, 15);
  doc.text(warningLines, MARGIN_X + 3, y + 4.3);
  y += warnBoxH + 5;

  // 2. Mapa de ubicación a 300 / 600 DPI
  y = drawSectionHeading(doc, '1. Mapa de ubicación geográfica del punto consultado', y);
  y = addFigureWithCaption(
    doc,
    mapImage,
    `Figura 1. Punto analizado (${formatDecimalCoord(selectedLocation.coordinates.lat, 5)}°, ${formatDecimalCoord(
      selectedLocation.coordinates.lng,
      5,
    )}°) sobre cartografía ${BASEMAP_CONFIGS[basemap].name}. Imagen renderizada a ${dpi} DPI (${mapImage.widthPx} × ${mapImage.heightPx} px).`,
    y,
    90,
  );

  // 3. Tabla comparativa lado a lado (página 2)
  doc.addPage();
  y = 18;
  y = drawSectionHeading(
    doc,
    '2. Tabla comparativa homologada: WorldClim 2.1 (1970-2000) vs CHELSA 2.1 (1981-2010)',
    y,
  );

  autoTable(doc, {
    startY: y,
    margin: { left: MARGIN_X, right: MARGIN_X },
    theme: 'striped',
    styles: {
      font: 'helvetica',
      fontSize: 6.9,
      cellPadding: 1.6,
      textColor: COLOR_SLATE_900,
      lineColor: COLOR_SLATE_200,
      lineWidth: 0.15,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: COLOR_SLATE_900,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 6.9,
    },
    alternateRowStyles: { fillColor: COLOR_SLATE_50 },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 13 },
      1: { cellWidth: 36 },
      2: { halign: 'right', cellWidth: 16 },
      3: { halign: 'right', cellWidth: 16 },
      4: { halign: 'center', cellWidth: 13 },
      5: { halign: 'right', fontStyle: 'bold', cellWidth: 16 },
      6: { halign: 'right', cellWidth: 18 },
      7: { cellWidth: 54, textColor: COLOR_SLATE_600, fontSize: 6.4 },
    },
    head: [
      [
        'BIO',
        'Variable',
        'WorldClim',
        'CHELSA',
        'Unidad',
        'Dif. abs.',
        'Dif. %',
        'Observaciones de comparabilidad',
      ],
    ],
    body: rows.map((row) => [
      row.code,
      pdfSafeText(row.shortLabel),
      row.worldclimValue !== null
        ? row.worldclimValue.toFixed(row.decimals)
        : row.worldclimStatus === 'nodata'
          ? 'NoData'
          : '-',
      row.chelsaValue !== null
        ? row.chelsaValue.toFixed(row.decimals)
        : row.chelsaStatus === 'nodata'
          ? 'NoData'
          : '-',
      pdfSafeText(row.unit),
      row.absoluteDiff !== null
        ? `${row.absoluteDiff > 0 ? '+' : ''}${row.absoluteDiff.toFixed(row.decimals)}`
        : '-',
      row.percentDiff !== null
        ? `${row.percentDiff > 0 ? '+' : ''}${row.percentDiff.toFixed(1)}%`
        : pdfSafeText(row.percentDiffAllowed ? '-' : 'N/A'),
      pdfSafeText(row.comparabilityNote),
    ]),
  });

  y = getLastTableY(doc, y) + 5;
  if (y > MAX_BODY_Y - 22) {
    doc.addPage();
    y = 18;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...COLOR_SLATE_900);
  doc.text('Referencias científicas y notas de escala', MARGIN_X, y);
  y += 4;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(...COLOR_SLATE_600);
  const refs = [
    '• Diferencia absoluta = CHELSA 2.1 - WorldClim 2.1 en unidad homologada. La diferencia porcentual solo se calcula para variables de razón física estricta (precipitación en mm, cuando WorldClim > 0), nunca para temperaturas en °C.',
    `• CHELSA 2.1: Karger et al. (2017, 2022) · ${CHELSA_DATASET_DOC_URL} · ${CHELSA_PAPER_DOI_URL}`,
    '• WorldClim 2.1: Fick & Hijmans (2017), Int. J. Climatol. 37(12): 4302-4315 · https://worldclim.org/data/worldclim21.html',
  ];
  for (const line of refs) {
    const wrapped = doc.splitTextToSize(pdfSafeText(line), CONTENT_W) as string[];
    doc.text(wrapped, MARGIN_X, y);
    y += wrapped.length * 3.4 + 1;
  }

  applyFootersToAllPages(doc, dpi, 'WorldClim 2.1 (1970-2000) vs CHELSA 2.1 (1981-2010)');

  const safeLat = selectedLocation.coordinates.lat.toFixed(4).replace('-', 'S');
  const safeLng = selectedLocation.coordinates.lng.toFixed(4).replace('-', 'O');
  const nameSlug = selectedLocation.locality?.primaryName
    ? `_${sanitizeFileSegment(selectedLocation.locality.primaryName)}`
    : '';
  doc.save(`BIOCLIMA_WorldClim_vs_CHELSA${nameSlug}_${safeLat}_${safeLng}_${dpi}dpi.pdf`);
}
