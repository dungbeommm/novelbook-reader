import type { NovelSummary } from "../types";

export interface FanTransform {
  offset: number;
  visible: boolean;
  zIndex: number;
  opacity: number;
  x: number;
  y: number;
  rotate: number;
  scale: number;
  brightness: number;
}

/**
 * Deduplicate featured novels by slug and normalized title so the 3D fan deck
 * never renders two identical cards side-by-side.
 */
export function deduplicateSpotlightNovels(
  novels: NovelSummary[]
): NovelSummary[] {
  const seenSlugs = new Set<string>();
  const seenTitles = new Set<string>();
  const result: NovelSummary[] = [];

  for (const novel of novels) {
    const normTitle = (novel.title || "").trim().toLowerCase();
    if (seenSlugs.has(novel.slug) || (normTitle && seenTitles.has(normTitle))) {
      continue;
    }
    seenSlugs.add(novel.slug);
    if (normTitle) seenTitles.add(normTitle);
    result.push(novel);
  }

  return result;
}

/**
 * Compute shortest signed circular offset from `activeIdx` to `itemIdx`
 * biased so there is 1 card on the left (-1) and up to 3 cards fanned on the right (+1, +2, +3).
 */
export function computeCircularOffset(
  itemIdx: number,
  activeIdx: number,
  total: number
): number {
  if (total <= 1) return 0;
  let diff = (itemIdx - activeIdx) % total;
  if (diff < 0) diff += total;
  if (diff === total - 1 && total >= 2) {
    return -1;
  }
  if (diff > Math.floor(total / 2) && diff > 3) {
    return diff - total;
  }
  return diff;
}

/**
 * Map a signed circular offset to smooth GPU-friendly 3D fan coordinates.
 */
export function getFanTransform(offset: number, isCompact: boolean): FanTransform {
  const scaleFactor = isCompact ? 0.72 : 1;

  if (offset === 0) {
    return {
      offset,
      visible: true,
      zIndex: 30,
      opacity: 1,
      x: 0,
      y: 0,
      rotate: 0,
      scale: 1,
      brightness: 1,
    };
  }

  if (offset === -1) {
    return {
      offset,
      visible: true,
      zIndex: 18,
      opacity: 0.76,
      x: Math.round(-74 * scaleFactor),
      y: Math.round(8 * scaleFactor),
      rotate: -7,
      scale: 0.86,
      brightness: 0.9,
    };
  }

  if (offset === 1) {
    return {
      offset,
      visible: true,
      zIndex: 22,
      opacity: 0.92,
      x: Math.round(56 * scaleFactor),
      y: Math.round(4 * scaleFactor),
      rotate: 4.5,
      scale: 0.92,
      brightness: 0.96,
    };
  }

  if (offset === 2) {
    return {
      offset,
      visible: true,
      zIndex: 14,
      opacity: 0.68,
      x: Math.round(104 * scaleFactor),
      y: Math.round(10 * scaleFactor),
      rotate: 8.5,
      scale: 0.84,
      brightness: 0.86,
    };
  }

  if (offset === 3) {
    return {
      offset,
      visible: true,
      zIndex: 8,
      opacity: 0.38,
      x: Math.round(146 * scaleFactor),
      y: Math.round(16 * scaleFactor),
      rotate: 12,
      scale: 0.76,
      brightness: 0.78,
    };
  }

  // Hidden cards tuck cleanly behind the deck on their respective side
  const hiddenDir = offset < 0 ? -1 : 1;
  return {
    offset,
    visible: false,
    zIndex: 1,
    opacity: 0,
    x: Math.round(hiddenDir * 120 * scaleFactor),
    y: Math.round(18 * scaleFactor),
    rotate: hiddenDir * 13,
    scale: 0.7,
    brightness: 0.75,
  };
}
