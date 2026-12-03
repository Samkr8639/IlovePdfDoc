export type HeroParticleIconId = 'pdf' | 'word' | 'image';

export interface HeroParticleIconMeta {
  readonly id: HeroParticleIconId;
  readonly label: string;
  readonly actionText: string;
  readonly ariaLabel: string;
  readonly accentHex: string;
  readonly orbSecondaryHex: string;
  readonly orbTertiaryHex: string;
  readonly headlineWord: string;
}

export const HERO_PARTICLE_ICONS: readonly HeroParticleIconMeta[] = [
  {
    id: 'pdf',
    label: 'PDF',
    actionText: 'CONVERT TO PDF',
    ariaLabel: 'Dotted PDF icon and particle text: Convert to PDF',
    accentHex: '#E5322D',
    orbSecondaryHex: '#38BDF8',
    orbTertiaryHex: '#7C3AED',
    headlineWord: 'tailor PDFs',
  },
  {
    id: 'word',
    label: 'Word',
    actionText: 'CONVERT TO WORD',
    ariaLabel: 'Dotted Word icon and particle text: Convert to Word',
    accentHex: '#2B5CE6',
    orbSecondaryHex: '#22D3EE',
    orbTertiaryHex: '#818CF8',
    headlineWord: 'tailor Word',
  },
  {
    id: 'image',
    label: 'Image',
    actionText: 'CONVERT TO JPG',
    ariaLabel: 'Dotted Image icon and particle text: Convert to JPG',
    accentHex: '#F97316',
    orbSecondaryHex: '#38BDF8',
    orbTertiaryHex: '#A855F7',
    headlineWord: 'convert files',
  },
] as const;

/**
 * Liquid Glass particle palette tokens:
 * Deep accent cores from each active --accent family paired with 10-15% near-white glassy
 * sparkles and #0B1220 slate ink typography dots (~85% opacity).
 */
export const HERO_PARTICLE_COLORS = {
  baseInkHex: '#0B1220',
  baseNavyHex: '#0B1220',
  sparkleWhiteHex: '#F8FAFC',
  pdfCoreHex: '#8E1915',
  pdfAccentHex: '#E5322D',
  wordCoreHex: '#1A368E',
  wordAccentHex: '#2B5CE6',
  imageCoreHex: '#9E3808',
  imageAccentHex: '#F97316',
  accentVioletHex: '#6366F1',
} as const;

export const DESKTOP_PARTICLE_COUNT = 26000;
export const MOBILE_PARTICLE_COUNT = 13500;
export const FALLBACK_2D_PARTICLE_COUNT = 10000;
export const FALLBACK_2D_MOBILE_COUNT = 5500;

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
  isWord: boolean;
  isSubtle: boolean;
  colorVariant: 'core' | 'accent' | 'sparkle' | 'wordInk';
}

const LOGICAL_SIZE = 420;

export function hexToRgbNormalized(hex: string): RgbColor {
  const clean = hex.replace('#', '').trim();
  const value = parseInt(clean, 16);
  const r = ((value >> 16) & 255) / 255;
  const g = ((value >> 8) & 255) / 255;
  const b = (value & 255) / 255;
  return { r, g, b, hex };
}

const COLOR_MAP: Record<
  HeroParticleIconId,
  { core: RgbColor; accent: RgbColor; sparkle: RgbColor; wordInk: RgbColor }
> = {
  pdf: {
    core: hexToRgbNormalized(HERO_PARTICLE_COLORS.pdfCoreHex),
    accent: hexToRgbNormalized(HERO_PARTICLE_COLORS.pdfAccentHex),
    sparkle: hexToRgbNormalized(HERO_PARTICLE_COLORS.sparkleWhiteHex),
    wordInk: hexToRgbNormalized(HERO_PARTICLE_COLORS.baseInkHex),
  },
  word: {
    core: hexToRgbNormalized(HERO_PARTICLE_COLORS.wordCoreHex),
    accent: hexToRgbNormalized(HERO_PARTICLE_COLORS.wordAccentHex),
    sparkle: hexToRgbNormalized(HERO_PARTICLE_COLORS.sparkleWhiteHex),
    wordInk: hexToRgbNormalized(HERO_PARTICLE_COLORS.baseInkHex),
  },
  image: {
    core: hexToRgbNormalized(HERO_PARTICLE_COLORS.imageCoreHex),
    accent: hexToRgbNormalized(HERO_PARTICLE_COLORS.imageAccentHex),
    sparkle: hexToRgbNormalized(HERO_PARTICLE_COLORS.sparkleWhiteHex),
    wordInk: hexToRgbNormalized(HERO_PARTICLE_COLORS.baseInkHex),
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
 * Resolves an adaptive particle budget scaled by viewport width, device capabilities,
 * and active renderer (WebGL2 vs Canvas 2D fallback). Mobile reduces count by ~48%.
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
    return 18000;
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

function drawParticleActionBanner(ctx: CanvasRenderingContext2D, actionText: string): void {
  // Hairline dotted rule dividing the icon silhouette above from label typography below
  ctx.strokeStyle = 'rgba(255, 255, 0, 0.55)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(96, 326);
  ctx.lineTo(324, 326);
  ctx.stroke();

  // Yellow channel (R=255, G=255, B=0) tags label typography pixels for #0B1220 ink allocation
  ctx.fillStyle = 'rgba(255, 255, 0, 1)';
  ctx.font = '800 31px "Inter", "Segoe UI", system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  const tracking = 3.2;
  const charWidths = Array.from(actionText).map((ch) =>
    typeof ctx.measureText === 'function' ? ctx.measureText(ch).width || 18 : 18
  );
  const totalWidth =
    charWidths.reduce((acc, w) => acc + w, 0) + Math.max(0, actionText.length - 1) * tracking;
  let cursorX = LOGICAL_SIZE * 0.5 - totalWidth * 0.5;
  const baselineY = 368;

  for (let i = 0; i < actionText.length; i++) {
    const ch = actionText[i];
    ctx.fillText(ch, cursorX, baselineY);
    cursorX += charWidths[i] + tracking;
  }
}

/**
 * Encodes icon + bottom particle words into RGBA pixel channels on an offscreen canvas:
 *  - Red only: structural silhouette & border outlines
 *  - Green + Blue (no Red): readable inner icon glyphs/shapes (PDF / W / mountain + sun)
 *  - Red + Green (no Blue / Yellow): action typography label below icon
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

  const meta = HERO_PARTICLE_ICONS.find((m) => m.id === iconId) ?? HERO_PARTICLE_ICONS[0];

  ctx.save();
  ctx.translate(68, 12);
  ctx.scale(0.79, 0.79);

  if (iconId === 'pdf') {
    const left = 72;
    const top = 36;
    const right = 288;
    const bottom = 324;
    const foldSize = 62;
    const radius = 20;

    ctx.fillStyle = 'rgba(255, 0, 0, 0.22)';
    drawDocumentBasePath(ctx, left, top, right, bottom, foldSize, radius);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 0, 0, 1)';
    ctx.lineWidth = 11.5;
    drawDocumentBasePath(ctx, left, top, right, bottom, foldSize, radius);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 0, 0, 0.65)';
    ctx.lineWidth = 3.2;
    drawDocumentBasePath(ctx, left + 12, top + 12, right - 12, bottom - 12, foldSize - 8, radius - 6);
    ctx.stroke();

    ctx.fillStyle = 'rgba(0, 220, 255, 0.78)';
    ctx.beginPath();
    ctx.moveTo(right - foldSize, top);
    ctx.lineTo(right, top + foldSize);
    ctx.lineTo(right - foldSize + 8, top + foldSize);
    ctx.quadraticCurveTo(right - foldSize, top + foldSize, right - foldSize, top + foldSize - 8);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(0, 195, 255, 1)';
    ctx.lineWidth = 8.5;
    drawDocumentFoldCrease(ctx, right, top, foldSize, 10);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 0, 0, 0.85)';
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(106, 86);
    ctx.lineTo(176, 86);
    ctx.moveTo(106, 106);
    ctx.lineTo(154, 106);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(0, 255, 255, 0.96)';
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.roundRect(96, 134, 168, 96, 14);
    ctx.stroke();

    ctx.fillStyle = 'rgba(0, 255, 255, 1)';
    ctx.font = '800 62px "Inter", "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PDF', 180, 184);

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

    ctx.fillStyle = 'rgba(255, 0, 0, 0.22)';
    drawDocumentBasePath(ctx, left, top, right, bottom, foldSize, radius);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 0, 0, 1)';
    ctx.lineWidth = 11.5;
    drawDocumentBasePath(ctx, left, top, right, bottom, foldSize, radius);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 0, 0, 0.62)';
    ctx.lineWidth = 3.2;
    drawDocumentBasePath(ctx, left + 12, top + 12, right - 12, bottom - 12, foldSize - 8, radius - 6);
    ctx.stroke();

    ctx.fillStyle = 'rgba(0, 220, 255, 0.78)';
    ctx.beginPath();
    ctx.moveTo(right - foldSize, top);
    ctx.lineTo(right, top + foldSize);
    ctx.lineTo(right - foldSize + 8, top + foldSize);
    ctx.quadraticCurveTo(right - foldSize, top + foldSize, right - foldSize, top + foldSize - 8);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(0, 195, 255, 1)';
    ctx.lineWidth = 8.5;
    drawDocumentFoldCrease(ctx, right, top, foldSize, 10);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(0, 255, 255, 0.96)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.roundRect(108, 92, 144, 128, 16);
    ctx.stroke();

    ctx.fillStyle = 'rgba(0, 255, 255, 1)';
    ctx.strokeStyle = 'rgba(0, 255, 255, 1)';
    ctx.lineWidth = 3.5;
    ctx.font = '800 92px "Inter", "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeText('W', 180, 160);
    ctx.fillText('W', 180, 160);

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
    const frameX = 48;
    const frameY = 64;
    const frameW = 264;
    const frameH = 232;
    const radius = 26;

    ctx.fillStyle = 'rgba(255, 0, 0, 0.16)';
    ctx.beginPath();
    ctx.roundRect(frameX, frameY, frameW, frameH, radius);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 0, 0, 1)';
    ctx.lineWidth = 11.5;
    ctx.beginPath();
    ctx.roundRect(frameX, frameY, frameW, frameH, radius);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 0, 0, 0.65)';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.roundRect(frameX + 14, frameY + 14, frameW - 28, frameH - 28, radius - 8);
    ctx.stroke();

    ctx.fillStyle = 'rgba(0, 255, 255, 0.95)';
    ctx.beginPath();
    ctx.arc(118, 130, 24, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(0, 255, 190, 0.85)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(118, 130, 34, 0, Math.PI * 2);
    ctx.stroke();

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

    ctx.strokeStyle = 'rgba(255, 0, 0, 0.92)';
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.moveTo(68, 272);
    ctx.lineTo(292, 272);
    ctx.stroke();
  }

  ctx.restore();
  drawParticleActionBanner(ctx, meta.actionText);

  return ctx.getImageData(0, 0, LOGICAL_SIZE, LOGICAL_SIZE);
}

/**
 * Samples RGBA image data on a jittered pixel grid into centered, padded particle targets
 * mapped to `(canvasWidth, canvasHeight)`.
 *
 * Colors icon dots using deep accent family cores + ~12% near-white glassy sparkles,
 * while rendering the bottom action label in #0B1220 slate ink at ~85% opacity.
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

  const step = 1;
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

      const isWord = rVal * aVal > 0.5 && gVal * aVal > 0.5 && bVal < 0.25;
      const isDetail = !isWord && gVal * aVal > 0.42;
      const isSubtleFill = !isWord && !isDetail && totalSignal < 0.45;

      const keepProb = isWord || isDetail ? 0.99 : isSubtleFill ? totalSignal * 0.64 : 0.94;
      if (rng() > keepProb) {
        continue;
      }

      const jitterRange = isWord ? 0.55 : isDetail ? 0.8 : 1.25;
      const jx = (px + (rng() - 0.5) * jitterRange) / width - 0.5;
      const jy = (py + (rng() - 0.5) * jitterRange) / height - 0.5;

      let colorVariant: RawCandidate['colorVariant'] = 'core';
      const roll = rng();

      if (isWord) {
        colorVariant = 'wordInk';
      } else if (isDetail) {
        if (roll < 0.13) {
          colorVariant = 'sparkle';
        } else if (roll < 0.68) {
          colorVariant = 'accent';
        } else {
          colorVariant = 'core';
        }
      } else if (!isSubtleFill) {
        if (roll < 0.12) {
          colorVariant = 'sparkle';
        } else if (roll < 0.42) {
          colorVariant = 'accent';
        } else {
          colorVariant = 'core';
        }
      } else {
        colorVariant = roll < 0.14 ? 'sparkle' : 'core';
      }

      candidates.push({
        nx: jx,
        ny: jy,
        weight: isWord ? 2.2 : isDetail ? 2.0 : isSubtleFill ? 0.45 : 1.05,
        isDetail: isDetail || isWord,
        isWord,
        isSubtle: isSubtleFill,
        colorVariant,
      });
    }
  }

  if (candidates.length === 0) {
    return buildFallbackGeometry(iconId, targetCount, canvasWidth, canvasHeight);
  }

  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = candidates[i];
    candidates[i] = candidates[j];
    candidates[j] = tmp;
  }

  const wordPool = candidates.filter((c) => c.isWord);
  const detailPool = candidates.filter((c) => c.isDetail && !c.isWord);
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
  const drawScale = minDim * 0.88;

  const palette = COLOR_MAP[iconId];

  const wordQuota = wordPool.length > 0 ? Math.floor(count * 0.22) : 0;
  const detailQuota = detailPool.length > 0 ? Math.floor(count * 0.34) : 0;
  const stippleQuota = stipplePool.length > 0 ? Math.floor(count * 0.11) : 0;
  const outlineQuota = count - wordQuota - detailQuota - stippleQuota;

  const selected: RawCandidate[] = [];

  for (let i = 0; i < wordQuota; i++) {
    selected.push(wordPool[i % wordPool.length]);
  }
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

  for (let i = selected.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = selected[i];
    selected[i] = selected[j];
    selected[j] = tmp;
  }

  for (let i = 0; i < count; i++) {
    const cand = selected[i];
    const jitterMul = cand.isWord ? 0.45 : cand.isDetail ? 0.85 : 1.25;
    const microX = (rng() - 0.5) * jitterMul;
    const microY = (rng() - 0.5) * jitterMul;

    x[i] = centerX + cand.nx * drawScale + microX;
    y[i] = centerY + cand.ny * drawScale + microY;

    const rgb =
      cand.colorVariant === 'wordInk'
        ? palette.wordInk
        : cand.colorVariant === 'sparkle'
          ? palette.sparkle
          : cand.colorVariant === 'accent'
            ? palette.accent
            : palette.core;

    r[i] = rgb.r;
    g[i] = rgb.g;
    b[i] = rgb.b;

    size[i] = cand.isWord
      ? 1.0 + rng() * 0.58
      : cand.isDetail
        ? 1.1 + rng() * 0.75
        : cand.isSubtle
          ? 0.9 + rng() * 0.45
          : 1.05 + rng() * 0.72;

    alpha[i] = cand.isWord
      ? 0.81 + rng() * 0.08
      : cand.colorVariant === 'sparkle'
        ? 0.86 + rng() * 0.14
        : cand.isDetail
          ? 0.84 + rng() * 0.14
          : cand.isSubtle
            ? 0.28 + rng() * 0.24
            : 0.74 + rng() * 0.22;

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
    const isWordZone = i % 5 === 0;
    const isAccentZone = !isWordZone && i % 3 === 0;
    const isSparkle = !isWordZone && i % 8 === 0;
    const edge = i % 4;
    let px = cx;
    let py = cy;

    if (isWordZone) {
      px = cx - half * 0.72 + t * half * 1.44;
      py = cy + half * 0.72;
    } else if (isAccentZone) {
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

    const rgb = isWordZone
      ? palette.wordInk
      : isSparkle
        ? palette.sparkle
        : isAccentZone
          ? palette.accent
          : palette.core;
    r[i] = rgb.r;
    g[i] = rgb.g;
    b[i] = rgb.b;
    size[i] = 1.05 + rng() * 0.65;
    alpha[i] = isWordZone ? 0.85 : isSparkle ? 0.92 : isAccentZone ? 0.9 : 0.8;
    isDetail[i] = isAccentZone || isWordZone ? 1 : 0;
  }

  return { iconId, count, x, y, r, g, b, size, alpha, isDetail };
}
