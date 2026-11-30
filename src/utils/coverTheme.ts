import { getCoverUrl } from "../api";
import type { NovelSummary } from "../types";

export interface CoverHueSeed {
  h: number;
  s: number;
}

export interface AdaptiveAccentPalette {
  accent: string;
  accentHover: string;
  accentText: string;
  accentSoft: string;
  accentBorder: string;
  accentGlow: string;
  accentShadow: string;
}

// Default signature vermilion seed (hue ~15deg)
export const DEFAULT_ACCENT_SEED: CoverHueSeed = { h: 15, s: 78 };

const FALLBACK_HUES = [214, 322, 152, 24, 250, 12];
const extractionCache = new Map<string, CoverHueSeed>();

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  const l = (max + min) / 2;

  if (d === 0) return [0, 0, l];
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);

  let h = 0;
  if (max === rn) {
    h = (gn - bn) / d + (gn < bn ? 6 : 0);
  } else if (max === gn) {
    h = (bn - rn) / d + 2;
  } else {
    h = (rn - gn) / d + 4;
  }
  return [(h * 60) % 360, s, l];
}

/**
 * Extract the dominant chromatic hue & saturation from raw RGBA pixel data.
 * Ignores near-black, near-white, and dull grey pixels so book covers produce
 * rich, vibrant adaptive UI accents.
 */
export function extractDominantHueFromRgba(
  rgba: Uint8ClampedArray | number[],
  fallbackSeed: CoverHueSeed = DEFAULT_ACCENT_SEED
): CoverHueSeed {
  const BIN_COUNT = 24; // 15-degree hue buckets
  const weights = new Float64Array(BIN_COUNT);
  const hueSum = new Float64Array(BIN_COUNT);
  const satSum = new Float64Array(BIN_COUNT);

  for (let i = 0; i + 3 < rgba.length; i += 4) {
    const a = rgba[i + 3];
    if (a < 180) continue;

    const [h, s, l] = rgbToHsl(rgba[i], rgba[i + 1], rgba[i + 2]);
    if (l < 0.12 || l > 0.88 || s < 0.16) continue;

    // Emphasize richly saturated mid-tone pixels (avoid muddy shadows & washed highlights)
    const midtoneWeight = 1 - Math.abs(l - 0.48) * 1.4;
    const w = s * s * Math.max(0.15, midtoneWeight);
    const bin = Math.floor(h / (360 / BIN_COUNT)) % BIN_COUNT;
    weights[bin] += w;
    hueSum[bin] += h * w;
    satSum[bin] += s * w;
  }

  let bestBin = -1;
  let bestWeight = 0;
  for (let b = 0; b < BIN_COUNT; b++) {
    if (weights[b] > bestWeight) {
      bestWeight = weights[b];
      bestBin = b;
    }
  }

  if (bestBin === -1 || bestWeight < 0.25) {
    return fallbackSeed;
  }

  const h = Math.round(hueSum[bestBin] / bestWeight) % 360;
  const s = Math.round((satSum[bestBin] / bestWeight) * 100);
  return { h: (h + 360) % 360, s: Math.max(42, Math.min(82, s)) };
}

/**
 * Compute a WCAG AA–calibrated adaptive accent palette for Light or Dark mode
 * from a cover's dominant hue & saturation.
 */
export function buildAdaptivePalette(
  seed: CoverHueSeed,
  isDark: boolean
): AdaptiveAccentPalette {
  const h = ((Math.round(seed.h) % 360) + 360) % 360;
  const s = Math.max(46, Math.min(80, Math.round(seed.s)));

  // Yellow / lime / cyan hues have higher perceived luminance, so lower L in light mode
  const isBrightHue = h >= 42 && h <= 185;

  if (isDark) {
    const btnL = isBrightHue ? 44 : 52;
    const textL = isBrightHue ? 66 : 68;
    const darkSat = Math.min(84, Math.max(58, s + 6));
    return {
      accent: `hsl(${h} ${darkSat}% ${btnL}%)`,
      accentHover: `hsl(${h} ${darkSat}% ${btnL - 6}%)`,
      accentText: `hsl(${h} ${Math.min(88, darkSat + 4)}% ${textL}%)`,
      accentSoft: `hsl(${h} ${darkSat}% 54% / 0.16)`,
      accentBorder: `hsl(${h} ${darkSat}% 60% / 0.36)`,
      accentGlow: `hsl(${h} ${darkSat}% 52% / 0.22)`,
      accentShadow: `hsl(${h} ${darkSat}% 48% / 0.45)`,
    };
  }

  const lightBtnL = isBrightHue ? 34 : 42;
  const lightSat = Math.min(76, Math.max(52, s));
  return {
    accent: `hsl(${h} ${lightSat}% ${lightBtnL}%)`,
    accentHover: `hsl(${h} ${lightSat}% ${lightBtnL - 6}%)`,
    accentText: `hsl(${h} ${lightSat}% ${lightBtnL}%)`,
    accentSoft: `hsl(${h} ${Math.min(70, lightSat)}% 96%)`,
    accentBorder: `hsl(${h} ${Math.min(62, lightSat)}% 84%)`,
    accentGlow: `hsl(${h} ${lightSat}% 52% / 0.13)`,
    accentShadow: `hsl(${h} ${lightSat}% ${lightBtnL}% / 0.38)`,
  };
}

export function getFallbackSeedForNovel(
  novel: Pick<NovelSummary, "slug" | "title">
): CoverHueSeed {
  const hue =
    FALLBACK_HUES[hashString(novel.title || novel.slug) % FALLBACK_HUES.length];
  return { h: hue, s: 64 };
}

/**
 * Load a novel's cover image onto a tiny offscreen canvas and extract its
 * dominant hue & saturation (cached per slug).
 */
export async function extractCoverThemeSeed(
  novel: Pick<NovelSummary, "slug" | "title" | "hasCover">
): Promise<CoverHueSeed> {
  const cached = extractionCache.get(novel.slug);
  if (cached) return cached;

  const fallback = getFallbackSeedForNovel(novel);
  if (!novel.hasCover || typeof document === "undefined") {
    extractionCache.set(novel.slug, fallback);
    return fallback;
  }

  try {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.referrerPolicy = "no-referrer";

    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("cover load failed"));
      img.src = getCoverUrl(novel.slug);
    });

    const w = 24;
    const h = 36;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) {
      extractionCache.set(novel.slug, fallback);
      return fallback;
    }

    ctx.drawImage(img, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h);
    const seed = extractDominantHueFromRgba(data, fallback);
    extractionCache.set(novel.slug, seed);
    return seed;
  } catch {
    extractionCache.set(novel.slug, fallback);
    return fallback;
  }
}

export function applyAccentPaletteToRoot(palette: AdaptiveAccentPalette) {
  if (typeof document === "undefined") return;
  const root = document.documentElement.style;
  root.setProperty("--nb-accent", palette.accent);
  root.setProperty("--nb-accent-hover", palette.accentHover);
  root.setProperty("--nb-accent-text", palette.accentText);
  root.setProperty("--nb-accent-soft", palette.accentSoft);
  root.setProperty("--nb-accent-border", palette.accentBorder);
  root.setProperty("--nb-accent-glow", palette.accentGlow);
  root.setProperty("--nb-accent-shadow", palette.accentShadow);
}
