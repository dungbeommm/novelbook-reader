import assert from "node:assert/strict";
import test from "node:test";
import {
  buildAdaptivePalette,
  DEFAULT_ACCENT_SEED,
  extractDominantHueFromRgba,
  rgbToHsl,
} from "./coverTheme";

test("rgbToHsl converts pure blue and pure orange accurately", () => {
  const [bh, bs, bl] = rgbToHsl(30, 100, 220);
  assert.ok(bh >= 210 && bh <= 225);
  assert.ok(bs > 0.65);
  assert.ok(bl > 0.4 && bl < 0.6);

  const [oh] = rgbToHsl(220, 90, 25);
  assert.ok(oh >= 15 && oh <= 26);
});

test("extractDominantHueFromRgba picks vibrant teal cover over black/white background pixels", () => {
  // 20 white pixels, 20 black pixels, 10 vibrant emerald-teal pixels
  const pixels: number[] = [];
  for (let i = 0; i < 20; i++) pixels.push(250, 250, 250, 255);
  for (let i = 0; i < 20; i++) pixels.push(10, 10, 12, 255);
  for (let i = 0; i < 10; i++) pixels.push(22, 165, 138, 255);

  const seed = extractDominantHueFromRgba(pixels, DEFAULT_ACCENT_SEED);
  assert.ok(seed.h >= 155 && seed.h <= 185, `Expected teal hue, got ${seed.h}`);
  assert.ok(seed.s >= 50);
});

test("extractDominantHueFromRgba falls back cleanly on monochrome greyscale covers", () => {
  const grey: number[] = [];
  for (let i = 0; i < 30; i++) grey.push(128, 128, 128, 255);
  const seed = extractDominantHueFromRgba(grey, { h: 215, s: 64 });
  assert.deepEqual(seed, { h: 215, s: 64 });
});

test("buildAdaptivePalette produces calibrated HSL CSS tokens for light and dark mode", () => {
  const light = buildAdaptivePalette({ h: 218, s: 70 }, false);
  const dark = buildAdaptivePalette({ h: 218, s: 70 }, true);

  assert.match(light.accent, /^hsl\(218 /);
  assert.match(light.accentSoft, /96%\)$/);
  assert.match(dark.accentText, /^hsl\(218 /);
  assert.match(dark.accentGlow, /0\.22\)$/);
});
