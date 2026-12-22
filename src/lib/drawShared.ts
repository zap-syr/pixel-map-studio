/** Drawing pieces that the LED and the projection test pattern share: text helpers, color bars and the logo. */
import { getPatternLogoImage, isPatternLogoLoading, type LogoImage, type LogoSource } from './logoImage';
import { getColorBarsLayout, type Box, type ColorBarsLayout } from './patternGeometry';

// Fixed font stack (no web font): exported images must not depend on whether a font has loaded
const FONT_FAMILY = 'Arial, Helvetica, sans-serif';

/** The only font of the patterns, always bold. */
export function boldFont(size: number): string {
  return `bold ${size}px ${FONT_FAMILY}`;
}

/** Black or white text color depending on background brightness (#rrggbb). */
export function contrastColor(hex: string): string {
  const channel = (start: number): number => {
    const c = parseInt(hex.slice(start, start + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  // Contrast vs white: 1.05 / (L + 0.05), vs black: (L + 0.05) / 0.05
  return (luminance + 0.05) / 0.05 > 1.05 / (luminance + 0.05) ? '#000000' : '#ffffff';
}

/** Luminance ramp, near-black and near-white patches of the third tier. */
function drawRampTier(ctx: CanvasRenderingContext2D, layout: ColorBarsLayout, totalH: number): void {
  const { x, y, w, h: h3 } = layout.ramp;
  const { midX, whiteX } = layout;

  // Left half: continuous 0-100% gradient with a center tick
  const ramp = ctx.createLinearGradient(x, 0, midX, 0);
  ramp.addColorStop(0, '#000000');
  ramp.addColorStop(1, '#ffffff');
  ctx.fillStyle = ramp;
  ctx.fillRect(x, y, midX - x + 0.5, h3);

  const tickW = Math.max(1, Math.round(totalH * 0.006));
  const tickX = Math.round(x + (midX - x) * 0.5);
  const tickH = Math.max(3, Math.round(h3 * 0.22));
  ctx.fillStyle = 'rgba(11, 11, 14, 0.72)';
  ctx.fillRect(tickX - tickW * 0.5, y, tickW, tickH);
  ctx.fillRect(tickX - tickW * 0.5, y + h3 - tickH, tickW, tickH);

  // Right half: near-black shadow detail, then near-white highlight clipping
  const drawGroup = (colors: readonly string[], from: number, to: number): void => {
    const step = (to - from) / colors.length;
    colors.forEach((color, i) => {
      const gx = from + i * step;
      ctx.fillStyle = color;
      ctx.fillRect(gx, y, (i === colors.length - 1 ? to - gx : step) + (i < colors.length - 1 ? 0.5 : 0), h3);
    });
  };
  drawGroup(['#000000', '#050505', '#0a0a0a', '#101010'], midX, whiteX);
  drawGroup(['#f0f0f0', '#f5f5f5', '#fafafa', '#ffffff'], whiteX, x + w);

  if (layout.showPatchTags) {
    const font = Math.max(7, Math.round(h3 * 0.22));
    const pad = Math.max(3, Math.round(font * 0.45));
    ctx.save();
    ctx.font = boldFont(font);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    if (ctx.measureText('WHT 94-100%').width <= x + w - whiteX - pad * 2) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.52)';
      ctx.fillText('BLK 0-6%', midX + pad, y + h3 - pad);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
      ctx.fillText('WHT 94-100%', whiteX + pad, y + h3 - pad);
    }
    ctx.restore();
  }
}

const SWATCHES: ReadonlyArray<{ color: string; tag: string }> = [
  { color: '#ffffff', tag: 'W' },
  { color: '#ff0000', tag: 'R' },
  { color: '#00ff00', tag: 'G' },
  { color: '#0000ff', tag: 'B' },
  { color: '#00ffff', tag: 'C' },
  { color: '#ff00ff', tag: 'M' },
  { color: '#ffff00', tag: 'Y' },
  { color: '#808080', tag: '50%' },
];

/**
 * Broadcast style color bars (SMPTE RP 219 inspired): eight color swatches, an 11-step gray wedge,
 * and a luminance ramp with near-black / near-white patches (a PLUGE-like strip).
 * `shadowScale`: canvas shadows ignore the transform, so a scaled drawing passes its scale.
 */
export function drawColorBars(ctx: CanvasRenderingContext2D, box: Box, shadowScale = 1): void {
  const layout = getColorBarsLayout(box);
  if (!layout) return;
  const { x, y, w, h } = box;
  ctx.save();

  // Soft drop shadow directly behind the flush tiers (no dark bezel or outline)
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = Math.max(2, Math.round(h * 0.02)) * shadowScale;
  ctx.shadowBlur = Math.max(4, Math.round(h * 0.06)) * shadowScale;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
  ctx.restore();

  // Tier 1: 100% white, R, G, B, C, M, Y and 50% gray
  const t1 = layout.swatches;
  const swW = w / SWATCHES.length;
  const tagFont = Math.max(7, Math.round(Math.min(t1.h * 0.18, swW * 0.24)));
  const tagPad = Math.max(2, Math.round(tagFont * 0.35));
  SWATCHES.forEach((swatch, i) => {
    const sx = x + i * swW;
    const last = i === SWATCHES.length - 1;
    ctx.fillStyle = swatch.color;
    ctx.fillRect(sx, t1.y, (last ? x + w - sx : swW) + (last ? 0 : 0.5), t1.h + 0.5);
    if (layout.showSwatchTags) {
      ctx.save();
      ctx.font = boldFont(tagFont);
      ctx.fillStyle = contrastColor(swatch.color);
      ctx.globalAlpha = 0.75;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(swatch.tag, sx + tagPad, t1.y + t1.h - tagPad);
      ctx.restore();
    }
  });

  // Tier 2: 0% to 100% in 10% steps
  const t2 = layout.gray;
  const stepW = w / 11;
  const gFont = Math.max(7, Math.round(Math.min(t2.h * 0.24, stepW * 0.32)));
  const gPad = Math.max(2, Math.round(gFont * 0.3));
  for (let i = 0; i <= 10; i++) {
    const value = Math.round((i / 10) * 255);
    const gx = x + i * stepW;
    ctx.fillStyle = `rgb(${value}, ${value}, ${value})`;
    ctx.fillRect(gx, t2.y, (i === 10 ? x + w - gx : stepW) + (i < 10 ? 0.5 : 0), t2.h + 0.5);
    if (layout.showGrayTags && (i === 0 || i === 5 || i === 10)) {
      ctx.save();
      ctx.font = boldFont(gFont);
      ctx.fillStyle = i >= 5 ? '#000000' : '#ffffff';
      ctx.globalAlpha = 0.68;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(String(i * 10), gx + stepW / 2, t2.y + t2.h - gPad);
      ctx.restore();
    }
  }

  // Tier 3: ramp and near-black / near-white patches
  drawRampTier(ctx, layout, h);

  ctx.restore();
}

/** Default placeholder: a small pixel grid mark and the app name in a rounded dark pill. */
function drawDefaultLogo(ctx: CanvasRenderingContext2D, box: Box): void {
  const { x, y, w, h } = box;
  const pad = h * 0.22;
  const iconSize = h - pad * 2;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(10, h * 0.22));
  ctx.fillStyle = 'rgba(13, 13, 15, 0.72)';
  ctx.fill();
  ctx.lineWidth = Math.max(1, h * 0.03);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.stroke();

  const ix = x + pad;
  const iy = y + pad;
  const cell = iconSize * 0.44;
  const gap = iconSize * 0.12;
  const cells: ReadonlyArray<readonly [number, number, string]> = [
    [0, 0, '#ededef'],
    [1, 0, '#3b82f6'],
    [0, 1, '#52525b'],
    [1, 1, '#9898a1'],
  ];
  for (const [col, row, color] of cells) {
    ctx.fillStyle = color;
    ctx.fillRect(ix + col * (cell + gap), iy + row * (cell + gap), cell, cell);
  }

  ctx.font = boldFont(Math.max(8, Math.round(h * 0.36)));
  ctx.fillStyle = '#ededef';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('PIXELMAP', ix + iconSize + pad * 0.75, y + h / 2);
  ctx.restore();
}

/**
 * The logo of a pattern or surface: the custom image, or the default emblem. `boxFor` places it and gets the
 * natural size of the custom image, or null for the emblem. Nothing is drawn when the logo is off.
 */
export function drawLogo(
  ctx: CanvasRenderingContext2D,
  source: LogoSource,
  boxFor: (image: { width: number; height: number } | null) => Box,
  logoImage?: LogoImage,
  shadowScale = 1,
): void {
  if (!source.showLogo) return;

  if (source.customLogoUrl) {
    const image = logoImage ?? getPatternLogoImage(source);
    if (image) {
      const box = boxFor({ width: image.naturalWidth, height: image.naturalHeight });
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
      ctx.shadowBlur = Math.max(2, box.h * 0.06) * shadowScale;
      ctx.drawImage(image, box.x, box.y, box.w, box.h);
      ctx.restore();
      return;
    }
    // Still decoding: draw nothing now, the caller redraws when the image is ready
    if (isPatternLogoLoading(source)) return;
  }
  drawDefaultLogo(ctx, boxFor(null));
}
