#!/usr/bin/env node
/**
 * Rasterise .github/social-preview.svg to the GitHub social image and the docs og:image.
 *
 *   npm install --no-save @resvg/resvg-js
 *   node scripts/render-social-preview.mjs
 *
 * Needs Inter and JetBrains Mono on the machine (the paths below). The PNGs in
 * git are the committed output, so this does not run in CI.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const { Resvg } = await import('@resvg/resvg-js');
const svg = readFileSync(join(repo, '.github/social-preview.svg'));
const resvg = new Resvg(svg, {
  fitTo: { mode: 'width', value: 1280 },
  font: {
    fontFiles: [
      '/usr/share/fonts/truetype/macos/Inter-Bold.ttf',
      '/usr/share/fonts/truetype/macos/Inter-SemiBold.ttf',
      '/usr/share/fonts/truetype/macos/Inter-Regular.ttf',
      '/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Medium.ttf',
      '/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Bold.ttf',
    ],
    loadSystemFonts: true,
    defaultFontFamily: 'Inter',
  },
});
const png = resvg.render().asPng();
const targets = [join(repo, '.github/social-preview.png'), join(repo, 'docs/public/og.png')];
for (const target of targets) writeFileSync(target, png);
console.log(`wrote ${png.length} bytes to ${targets.join(' and ')}`);
