export type HeroParticleIconId = 'pdf' | 'word' | 'image';

export interface HeroParticleIconMeta {
  readonly id: HeroParticleIconId;
  readonly label: string;
  readonly ariaLabel: string;
  readonly accentHex: string;
}

export const HERO_PARTICLE_ICONS: readonly HeroParticleIconMeta[] = [
  {
    id: 'pdf',
    label: 'PDF',
    ariaLabel: 'Dotted PDF icon',
    accentHex: '#E5484D',
  },
  {
    id: 'word',
    label: 'Word',
    ariaLabel: 'Dotted Word icon',
    accentHex: '#2B6CB0',
  },
  {
    id: 'image',
    label: 'Image',
    ariaLabel: 'Dotted Image icon',
    accentHex: '#0F766E',
  },
] as const;

export const HERO_PARTICLE_COLORS = {
  baseNavyHex: '#14213D',
  accentTealHex: '#0F766E',
  pdfAccentHex: '#E5484D',
  wordAccentHex: '#2B6CB0',
  imageAccentHex: '#0F766E',
} as const;

export const DESKTOP_PARTICLE_COUNT = 11500;
export const MOBILE_PARTICLE_COUNT = 5400;
export const FALLBACK_2D_PARTICLE_COUNT = 5200;
export const FALLBACK_2D_MOBILE_COUNT = 3200;

export interface RgbColor {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly hex: string;
}

export interface SampledIconGeometry {
  readonly iconId: HeroParticleIconId;
  readonly count: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly r: Float32Array;
  readonly g: Float32Array;
  readonly b: Float32Array;
  readonly size: Float32Array;
  readonly alpha: Float32Array;
  readonly isDetail: Uint8Array;
}

interface RawCandidate {
  nx: number;
  ny: number;
  weight: number;
  isDetail: boolean;
  isSubtle: boolean;
  colorVariant: 'base' | 'teal' | 'iconAccent';
}

const LOGICAL_SIZE = 360;

export function hexToRgbNormalized(hex: string): RgbColor {
  const clean = hex.replace('#', '').trim();
  const value = parseInt(clean, 16);
  const r = ((value >> 16) & 255) / 255;
  const g = ((value >> 8) & 255) / 255;
  const b = (value & 255) / 255;
  return { r, g, b, hex };
}

const COLOR_MAP: Record<HeroParticleIconId, { base: RgbColor; teal: RgbColor; accent: RgbColor }> = {
  pdf: {
    base: hexToRgbNormalized(HERO_PARTICLE_COLORS.baseNavyHex),
    teal: hexToRgbNormalized(HERO_PARTICLE_COLORS.accentTealHex),
    accent: hexToRgbNormalized(HERO_PARTICLE_COLORS.pdfAccentHex),
  },
  word: {
    base: hexToRgbNormalized(HERO_PARTICLE_COLORS.baseNavyHex),
    teal: hexToRgbNormalized(HERO_PARTICLE_COLORS.accentTealHex),
    accent: hexToRgbNormalized(HERO_PARTICLE_COLORS.wordAccentHex),
  },
  image: {
    base: hexToRgbNormalized(HERO_PARTICLE_COLORS.baseNavyHex),
    teal: hexToRgbNormalized(HERO_PARTICLE_COLORS.accentTealHex),
    accent: hexToRgbNormalized(HERO_PARTICLE_COLORS.imageAccentHex),
  },
};

/**
 * Deterministic PRNG so sampled icon shapes stay crisp, balanced, and repeatable across morphs.
 */
function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Resolves an appropriate particle budget scaled by viewport width, device capabilities,
 * and active renderer (WebGL2 vs Canvas 2D fallback).
 */
export function resolveParticleBudget(
  viewportWidth: number,
  useWebGL2: boolean,
  hardwareConcurrency = 8,
  deviceMemory = 8
): number {
  const isCompactViewport = viewportWidth < 768;
  const isLowEndDevice = hardwareConcurrency <= 4 || deviceMemory <= 4;

  if (!useWebGL2) {
    return isCompactViewport || isLowEndDevice
      ? FALLBACK_2D_MOBILE_COUNT
      : FALLBACK_2D_PARTICLE_COUNT;
  }

  if (isCompactViewport) {
    return MOBILE_PARTICLE_COUNT;
  }

  if (isLowEndDevice) {
    return 9400;
  }

  return DESKTOP_PARTICLE_COUNT;
}

const ICON_DENSITY_FACTOR: Record<HeroParticleIconId, number> = {
  pdf: 0.96,
  word: 1.0,
  image: 0.92,
};

function drawDocumentBasePath(
  ctx: CanvasRenderingContext2D,
  left: number,
  top: number,
  right: number,
  bottom: number,
  foldSize: number,
  radius: number
): void {
  ctx.beginPath();
  ctx.moveTo(left + radius, top);
  ctx.lineTo(right - foldSize, top);
  ctx.lineTo(right, top + foldSize);
  ctx.lineTo(right, bottom - radius);
  ctx.quadraticCurveTo(right, bottom, right - radius, bottom);
  ctx.lineTo(left + radius, bottom);
  ctx.quadraticCurveTo(left, bottom, left, bottom - radius);
  ctx.lineTo(left, top + radius);
  ctx.quadraticCurveTo(left, top, left + radius, top);
  ctx.closePath();
}

function drawDocumentFoldCrease(
  ctx: CanvasRenderingContext2D,
  right: number,
  top: number,
  foldSize: number,
  innerRadius = 10
): void {
  ctx.beginPath();
  ctx.moveTo(right - foldSize, top);
  ctx.lineTo(right - foldSize, top + foldSize - innerRadius);
  ctx.quadraticCurveTo(right - foldSize, top + foldSize, right - foldSize + innerRadius, top + foldSize);
  ctx.lineTo(right, top + foldSize);
}

/**
 * Encodes icon geometry into RGBA pixel channels on an offscreen canvas:
 *  - Red channel intensity: structural silhouette & border outlines (base #14213D dots)
 *  - Green channel intensity: readable inner icon glyphs/shapes (PDF / W / mountain + sun)
 *  - Blue channel intensity: fold corner / primary accent zones
 */
export function renderIconMaskToCanvas(
  iconId: HeroParticleIconId,
  canvas: HTMLCanvasElement
): ImageData | null {
  canvas.width = LOGICAL_SIZE;
  canvas.height = LOGICAL_SIZE;

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return null;
  }

  ctx.clearRect(0, 0, LOGICAL_SIZE, LOGICAL_SIZE);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (iconId === 'pdf') {
    const left = 72;
    const top = 36;
    const right = 288;
    const bottom = 324;
    const foldSize = 62;
    const radius = 20;

    // Layer 1: Light interior paper body stipple (Red low intensity -> sparse dots)
    ctx.fillStyle = 'rgba(255, 0, 0, 0.24)';
    drawDocumentBasePath(ctx, left, top, right, bottom, foldSize, radius);
    ctx.fill();

    // Strong outer document perimeter (Red full intensity)
    ctx.strokeStyle = 'rgba(255, 0, 0, 1)';
    ctx.lineWidth = 11;
    drawDocumentBasePath(ctx, left, top, right, bottom, foldSize, radius);
    ctx.stroke();

    // Inner secondary hairline contour for architectural depth
    ctx.strokeStyle = 'rgba(255, 0, 0, 0.65)';
    ctx.lineWidth = 3;
    drawDocumentBasePath(ctx, left + 12, top + 12, right - 12, bottom - 12, foldSize - 8, radius - 6);
    ctx.stroke();

    // Folded corner triangle highlight (Green + Blue -> crisp corner detail)
    ctx.fillStyle = 'rgba(80, 220, 255, 0.72)';
    ctx.beginPath();
    ctx.moveTo(right - foldSize, top);
    ctx.lineTo(right, top + foldSize);
    ctx.lineTo(right - foldSize + 8, top + foldSize);
    ctx.quadraticCurveTo(right - foldSize, top + foldSize, right - foldSize, top + foldSize - 8);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 160, 255, 1)';
    ctx.lineWidth = 8.5;
    drawDocumentFoldCrease(ctx, right, top, foldSize, 10);
    ctx.stroke();

    // Top document metadata lines above PDF emblem
    ctx.strokeStyle = 'rgba(255, 0, 0, 0.85)';
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(106, 86);
    ctx.lineTo(176, 86);
    ctx.moveTo(106, 106);
    ctx.lineTo(154, 106);
    ctx.stroke();

    // Rounded badge frame surrounding "PDF" letters (clean outline only so text stays razor sharp)
    ctx.strokeStyle = 'rgba(0, 255, 255, 0.96)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.roundRect(96, 134, 168, 96, 14);
    ctx.stroke();

    // Bold "PDF" lettering inside banner (Green 255 = highest density + accent mix)
    ctx.fillStyle = 'rgba(0, 255, 255, 1)';
    ctx.font = '800 62px "Inter", "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PDF', 180, 184);

    // Bottom horizontal summary lines
    ctx.strokeStyle = 'rgba(255, 0, 0, 0.88)';
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(106, 260);
    ctx.lineTo(254, 260);
    ctx.moveTo(106, 282);
    ctx.lineTo(222, 282);
    ctx.stroke();
  } else if (iconId === 'word') {
    const left = 72;
    const top = 36;
    const right = 288;
    const bottom = 324;
    const foldSize = 62;
    const radius = 20;

    // Subtle interior sheet stipple
    ctx.fillStyle = 'rgba(255, 0, 0, 0.22)';
    drawDocumentBasePath(ctx, left, top, right, bottom, foldSize, radius);
    ctx.fill();

    // Strong outer document perimeter
    ctx.strokeStyle = 'rgba(255, 0, 0, 1)';
    ctx.lineWidth = 11;
    drawDocumentBasePath(ctx, left, top, right, bottom, foldSize, radius);
    ctx.stroke();

    // Secondary interior border rule
    ctx.strokeStyle = 'rgba(255, 0, 0, 0.62)';
    ctx.lineWidth = 3;
    drawDocumentBasePath(ctx, left + 12, top + 12, right - 12, bottom - 12, foldSize - 8, radius - 6);
    ctx.stroke();

    // Folded corner crease + subtle highlight
    ctx.fillStyle = 'rgba(80, 210, 255, 0.68)';
    ctx.beginPath();
    ctx.moveTo(right - foldSize, top);
    ctx.lineTo(right, top + foldSize);
    ctx.lineTo(right - foldSize + 8, top + foldSize);
    ctx.quadraticCurveTo(right - foldSize, top + foldSize, right - foldSize, top + foldSize - 8);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 160, 255, 1)';
    ctx.lineWidth = 8.5;
    drawDocumentFoldCrease(ctx, right, top, foldSize, 10);
    ctx.stroke();

    // Word monogram shield frame (outline only for crisp internal negative space)
    ctx.strokeStyle = 'rgba(0, 255, 255, 0.96)';
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.roundRect(108, 92, 144, 128, 16);
    ctx.stroke();

    // Bold geometric "W" mark — thick filled + stroked strokes so W is crisp and unmistakable
    ctx.fillStyle = 'rgba(0, 255, 255, 1)';
    ctx.strokeStyle = 'rgba(0, 255, 255, 1)';
    ctx.lineWidth = 3.5;
    ctx.font = '800 92px "Inter", "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeText('W', 180, 160);
    ctx.fillText('W', 180, 160);

    // Rich Word document paragraph bars underneath
    ctx.strokeStyle = 'rgba(255, 0, 0, 0.9)';
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(106, 248);
    ctx.lineTo(254, 248);
    ctx.moveTo(106, 270);
    ctx.lineTo(254, 270);
    ctx.moveTo(106, 292);
    ctx.lineTo(208, 292);
    ctx.stroke();
  } else {
    // 'image' icon — rounded landscape picture frame with sun + mountains
    const frameX = 48;
    const frameY = 64;
    const frameW = 264;
    const frameH = 232;
    const radius = 26;

    // Gentle airy canvas fill inside picture frame
    ctx.fillStyle = 'rgba(255, 0, 0, 0.16)';
    ctx.beginPath();
    ctx.roundRect(frameX, frameY, frameW, frameH, radius);
    ctx.fill();

    // Bold outer picture frame border
    ctx.strokeStyle = 'rgba(255, 0, 0, 1)';
    ctx.lineWidth = 11.5;
    ctx.beginPath();
    ctx.roundRect(frameX, frameY, frameW, frameH, radius);
    ctx.stroke();

    // Inner matte hairline border
    ctx.strokeStyle = 'rgba(255, 0, 0, 0.65)';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.roundRect(frameX + 14, frameY + 14, frameW - 28, frameH - 28, radius - 8);
    ctx.stroke();

    // Radiant Sun circle in top-left sky (dense Green + Blue accent)
    ctx.fillStyle = 'rgba(0, 255, 255, 0.95)';
    ctx.beginPath();
    ctx.arc(118, 130, 24, 0, Math.PI * 2);
    ctx.fill();

    // Sun halo ring
    ctx.strokeStyle = 'rgba(0, 255, 190, 0.85)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(118, 130, 34, 0, Math.PI * 2);
    ctx.stroke();

    // Primary taller mountain peak
    ctx.fillStyle = 'rgba(0, 255, 220, 0.62)';
    ctx.beginPath();
    ctx.moveTo(72, 272);
    ctx.lineTo(166, 152);
    ctx.lineTo(256, 272);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(0, 255, 255, 1)';
    ctx.lineWidth = 9.5;
    ctx.beginPath();
    ctx.moveTo(72, 272);
    ctx.lineTo(166, 152);
    ctx.lineTo(256, 272);
    ctx.stroke();

    // Secondary foreground mountain peak
    ctx.fillStyle = 'rgba(0, 235, 190, 0.72)';
    ctx.beginPath();
    ctx.moveTo(168, 272);
    ctx.lineTo(232, 184);
    ctx.lineTo(294, 272);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(0, 255, 255, 1)';
    ctx.lineWidth = 9.5;
    ctx.beginPath();
    ctx.moveTo(168, 272);
    ctx.lineTo(232, 184);
    ctx.lineTo(294, 272);
    ctx.stroke();

    // Ground horizon rule inside frame
    ctx.strokeStyle = 'rgba(255, 0, 0, 0.92)';
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.moveTo(68, 272);
    ctx.lineTo(292, 272);
    ctx.stroke();
  }

  return ctx.getImageData(0, 0, LOGICAL_SIZE, LOGICAL_SIZE);
}

/**
 * Samples RGBA image data on a jittered grid into a fixed-length set of centered,
 * padded particle targets mapped to `(targetWidth, targetHeight)`.
 *
 * Produces ~85% deep Navy `#14213D` base dots and ~15% Ocean Teal `#0F766E` /
 * per-icon accent dots concentrated cleanly in readable icon details.
 */
export function sampleParticlesFromImageData(
  iconId: HeroParticleIconId,
  imageData: ImageData,
  targetCount: number,
  canvasWidth: number,
  canvasHeight: number
): SampledIconGeometry {
  const { width, height, data } = imageData;
  const seed = iconId === 'pdf' ? 104729 : iconId === 'word' ? 224737 : 350377;
  const rng = createSeededRng(seed);

  const candidates: RawCandidate[] = [];

  // Sample every 2px for crisp detail with stochastic rejection based on intensity
  const step = 2;
  for (let py = 0; py < height; py += step) {
    for (let px = 0; px < width; px += step) {
      const idx = (py * width + px) * 4;
      const rVal = data[idx] / 255;
      const gVal = data[idx + 1] / 255;
      const bVal = data[idx + 2] / 255;
      const aVal = data[idx + 3] / 255;

      const totalSignal = Math.max(rVal, gVal, bVal) * aVal;
      if (totalSignal < 0.08) {
        continue;
      }

      const isDetail = gVal * aVal > 0.42;
      const isHighlightAccent = bVal * aVal > 0.55;
      const isSubtleFill = !isDetail && totalSignal < 0.45;

      // Probabilistic retention so soft interior stipple stays sparse & airy while strokes/details are dense
      const keepProb = isDetail ? 0.98 : isSubtleFill ? totalSignal * 0.62 : 0.92;
      if (rng() > keepProb) {
        continue;
      }

      // Slight sub-pixel grid jitter so particles form an organic stipple instead of rigid scanlines
      const jitterRange = isDetail ? 1.45 : 2.15;
      const jx = (px + (rng() - 0.5) * jitterRange) / width - 0.5;
      const jy = (py + (rng() - 0.5) * jitterRange) / height - 0.5;

      // Accent budget ~15% overall, concentrated in inner details & corner highlights
      let colorVariant: RawCandidate['colorVariant'] = 'base';
      const roll = rng();
      if (isHighlightAccent && isDetail) {
        if (roll < 0.34) {
          colorVariant = 'iconAccent';
        } else if (roll < 0.46) {
          colorVariant = 'teal';
        }
      } else if (isDetail) {
        if (roll < 0.25) {
          colorVariant = 'iconAccent';
        } else if (roll < 0.36) {
          colorVariant = 'teal';
        }
      } else if (!isSubtleFill && roll < 0.032) {
        colorVariant = 'teal';
      }

      candidates.push({
        nx: jx,
        ny: jy,
        weight: isDetail ? 2.1 : isSubtleFill ? 0.45 : 1.05,
        isDetail,
        isSubtle: isSubtleFill,
        colorVariant,
      });
    }
  }

  // Fallback guard if canvas context returned an unexpectedly empty buffer
  if (candidates.length === 0) {
    return buildFallbackGeometry(iconId, targetCount, canvasWidth, canvasHeight);
  }

  // Re-order candidates semi-randomly via Fisher-Yates so morph streams sweep organically
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = candidates[i];
    candidates[i] = candidates[j];
    candidates[j] = tmp;
  }

  // Select or oversample cleanly to per-icon count scaled within budget
  const detailPool = candidates.filter((c) => c.isDetail);
  const outlinePool = candidates.filter((c) => !c.isDetail && !c.isSubtle);
  const stipplePool = candidates.filter((c) => c.isSubtle);

  const scaledTarget = Math.round(targetCount * ICON_DENSITY_FACTOR[iconId]);
  const count = Math.max(200, scaledTarget);
  const x = new Float32Array(count);
  const y = new Float32Array(count);
  const r = new Float32Array(count);
  const g = new Float32Array(count);
  const b = new Float32Array(count);
  const size = new Float32Array(count);
  const alpha = new Float32Array(count);
  const isDetailArr = new Uint8Array(count);

  const safeW = Math.max(160, canvasWidth);
  const safeH = Math.max(160, canvasHeight);
  const centerX = safeW * 0.5;
  const centerY = safeH * 0.5;
  const minDim = Math.min(safeW, safeH);
  // Generous padding (~13% on each side) keeps scattered particles safely within the stage
  const drawScale = minDim * 0.78;

  const palette = COLOR_MAP[iconId];

  // Guarantee high readability: reserve ~34% for detail glyph, ~50% for strong outline/bars, ~16% for airy stipple
  const detailQuota = detailPool.length > 0 ? Math.floor(count * 0.34) : 0;
  const stippleQuota = stipplePool.length > 0 ? Math.floor(count * 0.16) : 0;
  const outlineQuota = count - detailQuota - stippleQuota;

  const selected: RawCandidate[] = [];

  for (let i = 0; i < detailQuota; i++) {
    selected.push(detailPool[i % detailPool.length]);
  }
  const activeOutlinePool = outlinePool.length > 0 ? outlinePool : candidates;
  for (let i = 0; i < outlineQuota; i++) {
    selected.push(activeOutlinePool[i % activeOutlinePool.length]);
  }
  const activeStipplePool = stipplePool.length > 0 ? stipplePool : activeOutlinePool;
  for (let i = 0; i < stippleQuota; i++) {
    selected.push(activeStipplePool[i % activeStipplePool.length]);
  }

  // Final interleaved shuffle so detail particles don't sit sequentially at the head of index-mapped morphs
  for (let i = selected.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = selected[i];
    selected[i] = selected[j];
    selected[j] = tmp;
  }

  for (let i = 0; i < count; i++) {
    const cand = selected[i];
    // Micro-jitter when reusing a pool entry so overlapping points gain soft dot volume
    const microX = (rng() - 0.5) * (cand.isDetail ? 1.5 : 2.1);
    const microY = (rng() - 0.5) * (cand.isDetail ? 1.5 : 2.1);

    x[i] = centerX + cand.nx * drawScale + microX;
    y[i] = centerY + cand.ny * drawScale + microY;

    const rgb =
      cand.colorVariant === 'iconAccent'
        ? palette.accent
        : cand.colorVariant === 'teal'
          ? palette.teal
          : palette.base;

    r[i] = rgb.r;
    g[i] = rgb.g;
    b[i] = rgb.b;

    // Varied point diameter 1.0 - 2.2 CSS px for organic depth
    size[i] = cand.isDetail
      ? 1.25 + rng() * 0.95
      : cand.isSubtle
        ? 0.95 + rng() * 0.65
        : 1.1 + rng() * 1.05;

    // Opacity variation for painterly halftone luminance
    alpha[i] = cand.isDetail
      ? 0.78 + rng() * 0.22
      : cand.isSubtle
        ? 0.34 + rng() * 0.32
        : 0.64 + rng() * 0.34;

    isDetailArr[i] = cand.isDetail ? 1 : 0;
  }

  return {
    iconId,
    count,
    x,
    y,
    r,
    g,
    b,
    size,
    alpha,
    isDetail: isDetailArr,
  };
}

/**
 * Convenience helper to sample an icon directly using an offscreen `<canvas>`.
 */
export function sampleHeroIcon(
  iconId: HeroParticleIconId,
  targetCount: number,
  canvasWidth: number,
  canvasHeight: number,
  offscreenCanvas?: HTMLCanvasElement
): SampledIconGeometry {
  if (typeof document === 'undefined' && !offscreenCanvas) {
    return buildFallbackGeometry(iconId, targetCount, canvasWidth, canvasHeight);
  }

  const canvas = offscreenCanvas ?? document.createElement('canvas');
  const imageData = renderIconMaskToCanvas(iconId, canvas);
  if (!imageData) {
    return buildFallbackGeometry(iconId, targetCount, canvasWidth, canvasHeight);
  }

  return sampleParticlesFromImageData(iconId, imageData, targetCount, canvasWidth, canvasHeight);
}

/**
 * Geometric fallback sampler when an environment (e.g. non-canvas SSR or stripped test DOM)
 * cannot supply a 2D `ImageData` buffer.
 */
function buildFallbackGeometry(
  iconId: HeroParticleIconId,
  targetCount: number,
  canvasWidth: number,
  canvasHeight: number
): SampledIconGeometry {
  const rng = createSeededRng(iconId === 'pdf' ? 17 : iconId === 'word' ? 31 : 53);
  const safeW = Math.max(160, canvasWidth);
  const safeH = Math.max(160, canvasHeight);
  const cx = safeW * 0.5;
  const cy = safeH * 0.5;
  const half = Math.min(safeW, safeH) * 0.32;

  const count = Math.max(200, Math.round(targetCount * ICON_DENSITY_FACTOR[iconId]));
  const x = new Float32Array(count);
  const y = new Float32Array(count);
  const r = new Float32Array(count);
  const g = new Float32Array(count);
  const b = new Float32Array(count);
  const size = new Float32Array(count);
  const alpha = new Float32Array(count);
  const isDetail = new Uint8Array(count);
  const palette = COLOR_MAP[iconId];

  for (let i = 0; i < count; i++) {
    const t = rng();
    const isAccentZone = i % 7 === 0;
    const edge = i % 4;
    let px = cx;
    let py = cy;

    if (isAccentZone) {
      const ang = t * Math.PI * 2;
      const rad = rng() * half * 0.42;
      px = cx + Math.cos(ang) * rad;
      py = cy + Math.sin(ang) * rad;
    } else if (edge === 0) {
      px = cx - half * 0.8 + t * half * 1.6;
      py = cy - half;
    } else if (edge === 1) {
      px = cx + half * 0.8;
      py = cy - half + t * half * 2;
    } else if (edge === 2) {
      px = cx - half * 0.8 + t * half * 1.6;
      py = cy + half;
    } else {
      px = cx - half * 0.8;
      py = cy - half + t * half * 2;
    }

    x[i] = px + (rng() - 0.5) * 6;
    y[i] = py + (rng() - 0.5) * 6;

    const rgb = isAccentZone ? (i % 14 === 0 ? palette.teal : palette.accent) : palette.base;
    r[i] = rgb.r;
    g[i] = rgb.g;
    b[i] = rgb.b;
    size[i] = 1.1 + rng() * 1.0;
    alpha[i] = isAccentZone ? 0.85 : 0.72;
    isDetail[i] = isAccentZone ? 1 : 0;
  }

  return { iconId, count, x, y, r, g, b, size, alpha, isDetail };
}
