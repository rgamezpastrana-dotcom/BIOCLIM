import { BASEMAP_CONFIGS, MEXICO_INITIAL_VIEWPORT } from '../config/basemaps';
import type { PixelGeometry } from '../types/bioclima';
import type { BioclimLocalityRecord } from '../types/comparison';
import type { BasemapId, Coordinates } from '../types/geo';
import type { PdfDpiOption, RenderedPdfImage } from '../types/pdf';

const TILE_SIZE = 256;
const MAX_MERCATOR_LAT = 85.05112878;

function clampLat(lat: number): number {
  return Math.max(-MAX_MERCATOR_LAT, Math.min(MAX_MERCATOR_LAT, lat));
}

function lngToWorldX(lng: number, zoom: number): number {
  return ((lng + 180) / 360) * TILE_SIZE * Math.pow(2, zoom);
}

function latToWorldY(lat: number, zoom: number): number {
  const rad = (clampLat(lat) * Math.PI) / 180;
  const n = Math.log(Math.tan(Math.PI / 4 + rad / 2));
  return ((1 - n / Math.PI) / 2) * TILE_SIZE * Math.pow(2, zoom);
}

function worldXToLng(worldX: number, zoom: number): number {
  return (worldX / (TILE_SIZE * Math.pow(2, zoom))) * 360 - 180;
}

function worldYToLat(worldY: number, zoom: number): number {
  const n = Math.PI - (2 * Math.PI * worldY) / (TILE_SIZE * Math.pow(2, zoom));
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

function formatTileUrl(template: string, z: number, x: number, y: number): string {
  const n = Math.pow(2, z);
  const wrappedX = ((x % n) + n) % n;
  return template
    .replace('{z}', String(z))
    .replace('{x}', String(wrappedX))
    .replace('{y}', String(y));
}

function loadTileImage(url: string, timeoutMs = 7500): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let settled = false;

    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, timeoutMs);

    img.onload = () => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve(img);
      }
    };
    img.onerror = () => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve(null);
      }
    };
    img.src = url;
  });
}

function chooseNiceStep(spanDeg: number, targetTicks = 4): number {
  const rough = spanDeg / Math.max(1, targetTicks);
  const candidates = [
    0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 3, 5, 10, 15, 20, 30,
  ];
  for (const c of candidates) {
    if (c >= rough) return c;
  }
  return 30;
}

function formatAxisCoord(val: number, axis: 'lat' | 'lng', step: number): string {
  const decimals = step < 0.05 ? 3 : step < 0.5 ? 2 : step < 2 ? 1 : 0;
  const suffix =
    axis === 'lat' ? (val >= 0 ? 'N' : 'S') : val >= 0 ? 'E' : 'O';
  return `${Math.abs(val).toFixed(decimals)}°${suffix}`;
}

function chooseScaleBarMeters(maxMeters: number): { meters: number; label: string } {
  const niceValues = [
    100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000, 500000,
    1000000, 2000000,
  ];
  let chosen = niceValues[0];
  for (const v of niceValues) {
    if (v <= maxMeters) chosen = v;
  }
  const label = chosen >= 1000 ? `${chosen / 1000} km` : `${chosen} m`;
  return { meters: chosen, label };
}

interface MapViewportBox {
  mapX: number;
  mapY: number;
  mapW: number;
  mapH: number;
  center: Coordinates;
  /** Logical zoom (96 DPI equivalent) controlling geographic extent */
  extentZoom: number;
  /** Actual tile zoom fetched for crispness at 300 / 600 DPI */
  tileZoom: number;
}

async function drawBasemapTiles(
  ctx: CanvasRenderingContext2D,
  box: MapViewportBox,
  basemap: BasemapId,
  dpiScale: number,
): Promise<{ loaded: number; attempted: number }> {
  const config = BASEMAP_CONFIGS[basemap];
  const { mapX, mapY, mapW, mapH, center, extentZoom, tileZoom } = box;

  // Logical CSS-like pixels inside map viewport at extentZoom:
  const logicalMapW = mapW / dpiScale;
  const logicalMapH = mapH / dpiScale;
  const zoomFactor = Math.pow(2, tileZoom - extentZoom);

  // World coordinates at tileZoom
  const centerWorldX = lngToWorldX(center.lng, tileZoom);
  const centerWorldY = latToWorldY(center.lat, tileZoom);

  // World span at tileZoom corresponding to mapW x mapH
  const worldSpanW = logicalMapW * zoomFactor;
  const worldSpanH = logicalMapH * zoomFactor;
  const worldLeft = centerWorldX - worldSpanW / 2;
  const worldTop = centerWorldY - worldSpanH / 2;

  const minTileX = Math.floor(worldLeft / TILE_SIZE);
  const maxTileX = Math.floor((worldLeft + worldSpanW) / TILE_SIZE);
  const minTileY = Math.max(0, Math.floor(worldTop / TILE_SIZE));
  const maxTileIndex = Math.pow(2, tileZoom) - 1;
  const maxTileY = Math.min(maxTileIndex, Math.floor((worldTop + worldSpanH) / TILE_SIZE));

  const tileTasks: { tx: number; ty: number; url: string }[] = [];
  for (let ty = minTileY; ty <= maxTileY; ty++) {
    for (let tx = minTileX; tx <= maxTileX; tx++) {
      tileTasks.push({
        tx,
        ty,
        url: formatTileUrl(config.url, tileZoom, tx, ty),
      });
    }
  }

  // Fallback pale cartographic canvas background
  ctx.save();
  ctx.beginPath();
  ctx.rect(mapX, mapY, mapW, mapH);
  ctx.clip();
  ctx.fillStyle = basemap === 'satellite' ? '#132030' : '#EBF1F6';
  ctx.fillRect(mapX, mapY, mapW, mapH);

  const images = await Promise.all(tileTasks.map((t) => loadTileImage(t.url)));
  let loaded = 0;

  const pxPerWorldUnitX = mapW / worldSpanW;
  const pxPerWorldUnitY = mapH / worldSpanH;

  images.forEach((img, idx) => {
    if (!img) return;
    loaded += 1;
    const { tx, ty } = tileTasks[idx];
    const drawX = mapX + (tx * TILE_SIZE - worldLeft) * pxPerWorldUnitX;
    const drawY = mapY + (ty * TILE_SIZE - worldTop) * pxPerWorldUnitY;
    const drawW = TILE_SIZE * pxPerWorldUnitX + 0.75; // avoid hairline seams
    const drawH = TILE_SIZE * pxPerWorldUnitY + 0.75;
    ctx.drawImage(img, drawX, drawY, drawW, drawH);
  });

  ctx.restore();
  return { loaded, attempted: tileTasks.length };
}

function makeProjector(box: MapViewportBox, dpiScale: number) {
  const logicalMapW = box.mapW / dpiScale;
  const logicalMapH = box.mapH / dpiScale;
  const centerX = lngToWorldX(box.center.lng, box.extentZoom);
  const centerY = latToWorldY(box.center.lat, box.extentZoom);
  const worldLeft = centerX - logicalMapW / 2;
  const worldTop = centerY - logicalMapH / 2;

  return {
    toCanvas: (lat: number, lng: number) => ({
      x: box.mapX + (lngToWorldX(lng, box.extentZoom) - worldLeft) * dpiScale,
      y: box.mapY + (latToWorldY(lat, box.extentZoom) - worldTop) * dpiScale,
    }),
    bounds: {
      west: worldXToLng(worldLeft, box.extentZoom),
      east: worldXToLng(worldLeft + logicalMapW, box.extentZoom),
      north: worldYToLat(worldTop, box.extentZoom),
      south: worldYToLat(worldTop + logicalMapH, box.extentZoom),
    },
  };
}

function drawGraticuleAndFrame(
  ctx: CanvasRenderingContext2D,
  box: MapViewportBox,
  projector: ReturnType<typeof makeProjector>,
  basemap: BasemapId,
  scale: number,
) {
  const { mapX, mapY, mapW, mapH } = box;
  const { west, east, north, south } = projector.bounds;

  const lngStep = chooseNiceStep(Math.abs(east - west), 4);
  const latStep = chooseNiceStep(Math.abs(north - south), 3);

  const firstLng = Math.ceil(west / lngStep) * lngStep;
  const firstLat = Math.ceil(south / latStep) * latStep;

  ctx.save();
  ctx.beginPath();
  ctx.rect(mapX, mapY, mapW, mapH);
  ctx.clip();

  ctx.strokeStyle =
    basemap === 'satellite' ? 'rgba(255, 255, 255, 0.25)' : 'rgba(15, 23, 42, 0.16)';
  ctx.lineWidth = Math.max(1, 0.7 * scale);
  ctx.setLineDash([4 * scale, 4 * scale]);

  for (let lng = firstLng; lng <= east; lng += lngStep) {
    const { x } = projector.toCanvas(box.center.lat, lng);
    ctx.beginPath();
    ctx.moveTo(x, mapY);
    ctx.lineTo(x, mapY + mapH);
    ctx.stroke();
  }

  for (let lat = firstLat; lat <= north; lat += latStep) {
    const { y } = projector.toCanvas(lat, box.center.lng);
    ctx.beginPath();
    ctx.moveTo(mapX, y);
    ctx.lineTo(mapX + mapW, y);
    ctx.stroke();
  }
  ctx.restore();

  // Crisp neatline border
  ctx.save();
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = Math.max(1.2, 1.0 * scale);
  ctx.strokeRect(mapX, mapY, mapW, mapH);

  // Outer ticks & coordinate labels
  const tickLen = 4.5 * scale;
  const fontSize = Math.round(8.5 * scale);
  ctx.font = `500 ${fontSize}px "IBM Plex Mono", "Courier New", monospace`;
  ctx.fillStyle = '#334155';

  // Longitude ticks (top & bottom)
  ctx.textAlign = 'center';
  for (let lng = firstLng; lng <= east; lng += lngStep) {
    const { x } = projector.toCanvas(box.center.lat, lng);
    if (x < mapX + 18 * scale || x > mapX + mapW - 18 * scale) continue;

    ctx.beginPath();
    ctx.moveTo(x, mapY);
    ctx.lineTo(x, mapY - tickLen);
    ctx.moveTo(x, mapY + mapH);
    ctx.lineTo(x, mapY + mapH + tickLen);
    ctx.stroke();

    const label = formatAxisCoord(lng, 'lng', lngStep);
    ctx.textBaseline = 'bottom';
    ctx.fillText(label, x, mapY - tickLen - 2 * scale);
    ctx.textBaseline = 'top';
    ctx.fillText(label, x, mapY + mapH + tickLen + 2 * scale);
  }

  // Latitude ticks (left & right)
  ctx.textBaseline = 'middle';
  for (let lat = firstLat; lat <= north; lat += latStep) {
    const { y } = projector.toCanvas(lat, box.center.lng);
    if (y < mapY + 12 * scale || y > mapY + mapH - 12 * scale) continue;

    ctx.beginPath();
    ctx.moveTo(mapX, y);
    ctx.lineTo(mapX - tickLen, y);
    ctx.moveTo(mapX + mapW, y);
    ctx.lineTo(mapX + mapW + tickLen, y);
    ctx.stroke();

    const label = formatAxisCoord(lat, 'lat', latStep);
    ctx.textAlign = 'right';
    ctx.fillText(label, mapX - tickLen - 3 * scale, y);
    ctx.textAlign = 'left';
    ctx.fillText(label, mapX + mapW + tickLen + 3 * scale, y);
  }
  ctx.restore();
}

function drawNorthArrow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
) {
  const boxSize = 28 * scale;
  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = Math.max(1, 0.8 * scale);
  ctx.fillRect(x, y, boxSize, boxSize);
  ctx.strokeRect(x, y, boxSize, boxSize);

  const cx = x + boxSize / 2;
  const topY = y + 5 * scale;
  const botY = y + boxSize - 11 * scale;
  const halfW = 4.5 * scale;

  // Left half filled
  ctx.beginPath();
  ctx.moveTo(cx, topY);
  ctx.lineTo(cx - halfW, botY);
  ctx.lineTo(cx, botY - 2.5 * scale);
  ctx.closePath();
  ctx.fillStyle = '#0F172A';
  ctx.fill();

  // Right half outlined
  ctx.beginPath();
  ctx.moveTo(cx, topY);
  ctx.lineTo(cx + halfW, botY);
  ctx.lineTo(cx, botY - 2.5 * scale);
  ctx.closePath();
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = Math.max(0.8, 0.7 * scale);
  ctx.stroke();

  ctx.fillStyle = '#0F172A';
  ctx.font = `700 ${Math.round(8.5 * scale)}px "IBM Plex Sans", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText('N', cx, y + boxSize - 1.5 * scale);
  ctx.restore();
}

function drawScaleBar(
  ctx: CanvasRenderingContext2D,
  box: MapViewportBox,
  dpiScale: number,
  scale: number,
) {
  const metersPerLogicalPx =
    (156543.03392 * Math.cos((box.center.lat * Math.PI) / 180)) /
    Math.pow(2, box.extentZoom);
  const maxBarLogicalPx = Math.min(130, (box.mapW / dpiScale) * 0.28);
  const maxMeters = metersPerLogicalPx * maxBarLogicalPx;
  const { meters, label } = chooseScaleBarMeters(maxMeters);
  const barWidthPx = (meters / metersPerLogicalPx) * dpiScale;

  const pad = 10 * scale;
  const panelH = 22 * scale;
  const panelW = barWidthPx + 18 * scale;
  const px = box.mapX + pad;
  const py = box.mapY + box.mapH - panelH - pad;

  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = Math.max(1, 0.7 * scale);
  ctx.fillRect(px, py, panelW, panelH);
  ctx.strokeRect(px, py, panelW, panelH);

  const bx = px + 9 * scale;
  const by = py + panelH - 8 * scale;
  const bh = 4 * scale;

  // Alternating black/white segments
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(bx, by, barWidthPx / 2, bh);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(bx + barWidthPx / 2, by, barWidthPx / 2, bh);
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = Math.max(0.8, 0.7 * scale);
  ctx.strokeRect(bx, by, barWidthPx, bh);

  ctx.fillStyle = '#0F172A';
  ctx.font = `600 ${Math.round(8 * scale)}px "IBM Plex Mono", monospace`;
  ctx.textBaseline = 'bottom';
  ctx.textAlign = 'left';
  ctx.fillText('0', bx, by - 2 * scale);
  ctx.textAlign = 'right';
  ctx.fillText(label, bx + barWidthPx, by - 2 * scale);
  ctx.restore();
}

function drawAttributionBar(
  ctx: CanvasRenderingContext2D,
  box: MapViewportBox,
  basemap: BasemapId,
  dpi: PdfDpiOption,
  scale: number,
) {
  const provider = BASEMAP_CONFIGS[basemap].provider;
  const text = `Mapa base: ${provider} · WGS 84 (EPSG:4326) · ${dpi} DPI`;
  ctx.save();
  ctx.font = `500 ${Math.round(7.5 * scale)}px "IBM Plex Sans", sans-serif`;
  ctx.fillStyle = '#475569';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.fillText(text, box.mapX + box.mapW, box.mapY - 17 * scale);
  ctx.restore();
}

function pickOptimalTileZoom(extentZoom: number, maxZoom: number, dpi: PdfDpiOption): number {
  const boost = dpi >= 600 ? 2 : 1;
  return Math.max(1, Math.min(maxZoom, Math.round(extentZoom) + boost));
}

/**
 * Renderiza el mapa de ubicación de una consulta puntual a resolución real de 300 o 600 DPI,
 * incluyendo marcador, huella del píxel WorldClim (~1 km), cuadrícula WGS 84, escala gráfica,
 * flecha de norte y mapa recuadro de contexto regional.
 */
export async function renderSinglePointLocationMap(params: {
  point: Coordinates;
  pixel: PixelGeometry | null;
  basemap: BasemapId;
  viewportZoom: number;
  widthMm: number;
  heightMm: number;
  dpi: PdfDpiOption;
}): Promise<RenderedPdfImage> {
  const { point, pixel, basemap, viewportZoom, widthMm, heightMm, dpi } = params;
  const widthPx = Math.round((widthMm / 25.4) * dpi);
  const heightPx = Math.round((heightMm / 25.4) * dpi);
  const dpiScale = dpi / 96;

  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el lienzo cartográfico de alta resolución.');
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, widthPx, heightPx);

  const padLeft = Math.round(44 * dpiScale);
  const padRight = Math.round(44 * dpiScale);
  const padTop = Math.round(28 * dpiScale);
  const padBottom = Math.round(24 * dpiScale);

  // Choose an informative regional extent zoom:
  // If user is zoomed in nicely (9..14), honor it; otherwise default to 11 (or 12 when pixel is known)
  const extentZoom =
    viewportZoom >= 8 && viewportZoom <= 14
      ? viewportZoom
      : pixel
        ? 11.5
        : 10.5;
  const maxZoom = BASEMAP_CONFIGS[basemap].maxZoom;
  const tileZoom = Math.min(maxZoom, pickOptimalTileZoom(extentZoom, maxZoom, dpi));

  const box: MapViewportBox = {
    mapX: padLeft,
    mapY: padTop,
    mapW: widthPx - padLeft - padRight,
    mapH: heightPx - padTop - padBottom,
    center: point,
    extentZoom,
    tileZoom,
  };

  const tileStats = await drawBasemapTiles(ctx, box, basemap, dpiScale);
  const projector = makeProjector(box, dpiScale);

  // Draw pixel footprint rectangle (~1 km WorldClim cell) if available
  if (pixel) {
    const [[southLat, westLng], [northLat, eastLng]] = pixel.bounds;
    const nw = projector.toCanvas(northLat, westLng);
    const se = projector.toCanvas(southLat, eastLng);
    const rectW = Math.max(4 * dpiScale, se.x - nw.x);
    const rectH = Math.max(4 * dpiScale, se.y - nw.y);

    ctx.save();
    ctx.beginPath();
    ctx.rect(box.mapX, box.mapY, box.mapW, box.mapH);
    ctx.clip();

    ctx.fillStyle = 'rgba(217, 119, 6, 0.22)';
    ctx.strokeStyle = '#B45309';
    ctx.lineWidth = Math.max(1.5, 1.4 * dpiScale);
    ctx.setLineDash([4 * dpiScale, 2.5 * dpiScale]);
    ctx.fillRect(nw.x, nw.y, rectW, rectH);
    ctx.strokeRect(nw.x, nw.y, rectW, rectH);
    ctx.restore();
  }

  // Draw queried point crosshair & marker
  const pt = projector.toCanvas(point.lat, point.lng);
  ctx.save();
  ctx.beginPath();
  ctx.rect(box.mapX, box.mapY, box.mapW, box.mapH);
  ctx.clip();

  // Outer halo ring
  ctx.beginPath();
  ctx.arc(pt.x, pt.y, 13 * dpiScale, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(15, 118, 110, 0.18)';
  ctx.fill();
  ctx.strokeStyle = '#0F766E';
  ctx.lineWidth = Math.max(1.2, 1.2 * dpiScale);
  ctx.stroke();

  // Crosshair arms
  const armInner = 6 * dpiScale;
  const armOuter = 17 * dpiScale;
  ctx.beginPath();
  ctx.moveTo(pt.x - armOuter, pt.y);
  ctx.lineTo(pt.x - armInner, pt.y);
  ctx.moveTo(pt.x + armInner, pt.y);
  ctx.lineTo(pt.x + armOuter, pt.y);
  ctx.moveTo(pt.x, pt.y - armOuter);
  ctx.lineTo(pt.x, pt.y - armInner);
  ctx.moveTo(pt.x, pt.y + armInner);
  ctx.lineTo(pt.x, pt.y + armOuter);
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = Math.max(2.4, 2.6 * dpiScale);
  ctx.stroke();
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = Math.max(1.2, 1.2 * dpiScale);
  ctx.stroke();

  // Center pin dot
  ctx.beginPath();
  ctx.arc(pt.x, pt.y, 4.5 * dpiScale, 0, Math.PI * 2);
  ctx.fillStyle = '#0F766E';
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = Math.max(1.5, 1.5 * dpiScale);
  ctx.stroke();
  ctx.restore();

  // Draw small regional inset locator map (bottom-right inside map frame)
  const insetW = Math.round(box.mapW * 0.25);
  const insetH = Math.round(box.mapH * 0.30);
  const insetPad = Math.round(8 * dpiScale);
  const insetX = box.mapX + box.mapW - insetW - insetPad;
  const insetY = box.mapY + box.mapH - insetH - insetPad;

  const isInMexicoRegion =
    point.lat >= 12 && point.lat <= 35 && point.lng >= -121 && point.lng <= -84;
  const insetCenter = isInMexicoRegion ? MEXICO_INITIAL_VIEWPORT.center : point;
  const insetExtentZoom = isInMexicoRegion ? 3.4 : 4;
  const insetBox: MapViewportBox = {
    mapX: insetX,
    mapY: insetY,
    mapW: insetW,
    mapH: insetH,
    center: insetCenter,
    extentZoom: insetExtentZoom,
    tileZoom: dpi >= 600 ? 5 : 4,
  };

  ctx.save();
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(insetX - 2 * dpiScale, insetY - 2 * dpiScale, insetW + 4 * dpiScale, insetH + 4 * dpiScale);
  ctx.restore();

  await drawBasemapTiles(ctx, insetBox, 'topographic', dpiScale);
  const insetProj = makeProjector(insetBox, dpiScale);
  const insetPt = insetProj.toCanvas(point.lat, point.lng);

  ctx.save();
  ctx.beginPath();
  ctx.rect(insetX, insetY, insetW, insetH);
  ctx.clip();
  ctx.beginPath();
  ctx.arc(insetPt.x, insetPt.y, 4 * dpiScale, 0, Math.PI * 2);
  ctx.fillStyle = '#DC2626';
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = Math.max(1.2, 1.3 * dpiScale);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = Math.max(1.2, 1.0 * dpiScale);
  ctx.strokeRect(insetX, insetY, insetW, insetH);
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.fillRect(insetX + 1, insetY + 1, Math.min(insetW - 2, 74 * dpiScale), 12 * dpiScale);
  ctx.fillStyle = '#0F172A';
  ctx.font = `600 ${Math.round(7 * dpiScale)}px "IBM Plex Sans", sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('Contexto regional', insetX + 3.5 * dpiScale, insetY + 2.5 * dpiScale);
  ctx.restore();

  // Graticule, neatline, north arrow, scale bar, attribution
  drawGraticuleAndFrame(ctx, box, projector, basemap, dpiScale);
  drawNorthArrow(ctx, box.mapX + box.mapW - 36 * dpiScale, box.mapY + 8 * dpiScale, dpiScale);
  drawScaleBar(ctx, box, dpiScale, dpiScale);
  drawAttributionBar(ctx, box, basemap, dpi, dpiScale);

  const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
  canvas.width = 0;
  canvas.height = 0;

  return {
    dataUrl,
    format: 'JPEG',
    widthPx,
    heightPx,
    widthMm,
    heightMm,
    dpi,
    tilesLoaded: tileStats.loaded,
    tilesAttempted: tileStats.attempted,
  };
}

/**
 * Renderiza el mapa de distribución de múltiples localidades comparadas a 300 o 600 DPI.
 */
export async function renderMultiLocalityMap(params: {
  localities: BioclimLocalityRecord[];
  basemap: BasemapId;
  widthMm: number;
  heightMm: number;
  dpi: PdfDpiOption;
}): Promise<RenderedPdfImage> {
  const { localities, basemap, widthMm, heightMm, dpi } = params;
  const widthPx = Math.round((widthMm / 25.4) * dpi);
  const heightPx = Math.round((heightMm / 25.4) * dpi);
  const dpiScale = dpi / 96;

  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el lienzo del mapa comparativo.');
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, widthPx, heightPx);

  const padLeft = Math.round(44 * dpiScale);
  const padRight = Math.round(44 * dpiScale);
  const padTop = Math.round(28 * dpiScale);
  const padBottom = Math.round(24 * dpiScale);
  const mapW = widthPx - padLeft - padRight;
  const mapH = heightPx - padTop - padBottom;
  const logicalMapW = mapW / dpiScale;
  const logicalMapH = mapH / dpiScale;

  let center: Coordinates = MEXICO_INITIAL_VIEWPORT.center;
  let extentZoom = 5;

  if (localities.length === 1) {
    center = localities[0].coordinates;
    extentZoom = 10;
  } else if (localities.length >= 2) {
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLng = Infinity;
    let maxLng = -Infinity;
    for (const loc of localities) {
      if (loc.coordinates.lat < minLat) minLat = loc.coordinates.lat;
      if (loc.coordinates.lat > maxLat) maxLat = loc.coordinates.lat;
      if (loc.coordinates.lng < minLng) minLng = loc.coordinates.lng;
      if (loc.coordinates.lng > maxLng) maxLng = loc.coordinates.lng;
    }

    center = {
      lat: (minLat + maxLat) / 2,
      lng: (minLng + maxLng) / 2,
    };

    // Solve extentZoom so bounding box fits inside 76% of mapW x mapH
    const usableW = logicalMapW * 0.74;
    const usableH = logicalMapH * 0.74;
    const dx0 = Math.abs(lngToWorldX(maxLng, 0) - lngToWorldX(minLng, 0));
    const dy0 = Math.abs(latToWorldY(minLat, 0) - latToWorldY(maxLat, 0));

    if (dx0 < 1e-6 && dy0 < 1e-6) {
      extentZoom = 10;
    } else {
      const zX = dx0 > 1e-6 ? Math.log2(usableW / dx0) : 12;
      const zY = dy0 > 1e-6 ? Math.log2(usableH / dy0) : 12;
      extentZoom = Math.max(2.5, Math.min(12.5, Math.min(zX, zY)));
    }
  }

  const maxZoom = BASEMAP_CONFIGS[basemap].maxZoom;
  // Cap tileZoom so tile count stays reasonable even on wide extents
  const rawTileZoom = pickOptimalTileZoom(extentZoom, maxZoom, dpi);
  const tileZoom = Math.min(maxZoom, rawTileZoom);

  const box: MapViewportBox = {
    mapX: padLeft,
    mapY: padTop,
    mapW,
    mapH,
    center,
    extentZoom,
    tileZoom,
  };

  const tileStats = await drawBasemapTiles(ctx, box, basemap, dpiScale);
  const projector = makeProjector(box, dpiScale);

  // Draw locality markers & code badges
  ctx.save();
  ctx.beginPath();
  ctx.rect(box.mapX, box.mapY, box.mapW, box.mapH);
  ctx.clip();

  for (const loc of localities) {
    const pt = projector.toCanvas(loc.coordinates.lat, loc.coordinates.lng);

    // Outer white ring
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 7.5 * dpiScale, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();

    // Colored marker dot
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 5.5 * dpiScale, 0, Math.PI * 2);
    ctx.fillStyle = loc.markerColor;
    ctx.fill();

    // Crisp label callout right above marker
    const labelText = loc.code;
    ctx.font = `700 ${Math.round(8.5 * dpiScale)}px "IBM Plex Mono", monospace`;
    const metrics = ctx.measureText(labelText);
    const pillW = metrics.width + 8 * dpiScale;
    const pillH = 12 * dpiScale;
    const lx = pt.x - pillW / 2;
    const ly = pt.y - 9.5 * dpiScale - pillH;

    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.strokeStyle = loc.markerColor;
    ctx.lineWidth = Math.max(1, 1.0 * dpiScale);
    ctx.fillRect(lx, ly, pillW, pillH);
    ctx.strokeRect(lx, ly, pillW, pillH);

    ctx.fillStyle = '#0F172A';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(labelText, pt.x, ly + pillH / 2 + 0.5 * dpiScale);
  }
  ctx.restore();

  drawGraticuleAndFrame(ctx, box, projector, basemap, dpiScale);
  drawNorthArrow(ctx, box.mapX + box.mapW - 36 * dpiScale, box.mapY + 8 * dpiScale, dpiScale);
  drawScaleBar(ctx, box, dpiScale, dpiScale);
  drawAttributionBar(ctx, box, basemap, dpi, dpiScale);

  const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
  canvas.width = 0;
  canvas.height = 0;

  return {
    dataUrl,
    format: 'JPEG',
    widthPx,
    heightPx,
    widthMm,
    heightMm,
    dpi,
    tilesLoaded: tileStats.loaded,
    tilesAttempted: tileStats.attempted,
  };
}
