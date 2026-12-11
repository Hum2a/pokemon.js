#!/usr/bin/env node
/**
 * Prepend a changelog section for the version being released.
 * Subjects come from commits since the previous tag (or the whole history
 * when there is no tag yet). npm version only copies the existing file.
 */
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const version = process.argv[2];
if (!version) {
  console.error('usage: node scripts/release-changelog.mjs <version>');
  process.exit(1);
}

function git(args) {
  return execSync(`git ${args}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

let range = 'HEAD';
try {
  const tag = git('describe --tags --abbrev=0');
  if (tag) range = `${tag}..HEAD`;
} catch {
  range = 'HEAD';
}

const subjects = git(`log --pretty=format:%s ${range}`)
  .split('\n')
  .map((line) => line.trim())
  .filter(Boolean)
  .map((line) => `- ${line}`);
const notes = subjects.length > 0 ? subjects.join('\n') : '- Release.';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const file = join(repo, 'packages/pokemon.js/CHANGELOG.md');
const current = readFileSync(file, 'utf8');
const entry = `## ${version}\n\n${notes}\n\n`;
const heading = '# @hum2a/pokemon.js\n';
if (!current.startsWith(heading)) {
  console.error(`packages/pokemon.js/CHANGELOG.md does not start with ${heading.trim()}`);
  process.exit(1);
}
if (current.includes(`\n## ${version}\n`) || current.startsWith(`${heading}\n## ${version}\n`)) {
  console.log(`changelog already has ${version}`);
  process.exit(0);
}
writeFileSync(file, `${heading}\n${entry}${current.slice(heading.length).replace(/^\n+/, '')}`);
console.log(`changelog: added ${version} (${subjects.length} commits since ${range})`);
