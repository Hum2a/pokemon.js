#!/usr/bin/env node
/**
 * Rasterise .github/social-preview.svg to the GitHub social image and the docs og:image.
 *
 *   npm install --no-save @resvg/resvg-js
 *   node scripts/render-social-preview.mjs
 *
 * Looks for Inter and JetBrains Mono on this machine (Linux font dirs, macOS
 * /Library/Fonts and ~/Library/Fonts, Homebrew). Missing faces fall back to
 * whatever resvg loads from the system. The PNGs in git are the committed
 * output, so this does not run in CI.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const wanted = new Set([
  'Inter-Bold.ttf',
  'Inter-SemiBold.ttf',
  'Inter-Regular.ttf',
  'JetBrainsMono-Medium.ttf',
  'JetBrainsMono-Bold.ttf',
]);

function findFonts() {
  const roots = [
    '/usr/share/fonts',
    '/Library/Fonts',
    join(homedir(), 'Library/Fonts'),
    '/opt/homebrew/share/fonts',
    '/usr/local/share/fonts',
    join(homedir(), '.local/share/fonts'),
  ].filter((dir) => existsSync(dir));
  const found = new Map();
  const stack = roots.map((dir) => ({ dir, depth: 0 }));
  while (stack.length && found.size < wanted.size) {
    const { dir, depth } = stack.pop();
    let entries = [];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (depth < 4) stack.push({ dir: path, depth: depth + 1 });
      } else if (wanted.has(entry.name) && !found.has(entry.name)) {
        found.set(entry.name, path);
      }
    }
  }
  return [...found.values()];
}

const fontFiles = findFonts();
console.log(fontFiles.length ? `fonts: ${fontFiles.join(', ')}` : 'no Inter or JetBrains Mono files found; using system fonts');

const { Resvg } = await import('@resvg/resvg-js');
const svg = readFileSync(join(repo, '.github/social-preview.svg'));
const resvg = new Resvg(svg, {
  fitTo: { mode: 'width', value: 1280 },
  font: {
    fontFiles,
    loadSystemFonts: true,
    defaultFontFamily: 'Inter',
  },
});
const png = resvg.render().asPng();
const targets = [join(repo, '.github/social-preview.png'), join(repo, 'docs/public/og.png')];
for (const target of targets) writeFileSync(target, png);
console.log(`wrote ${png.length} bytes to ${targets.join(' and ')}`);
