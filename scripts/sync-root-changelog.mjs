#!/usr/bin/env node
/**
 * Copy the Changesets changelog onto the repository root.
 * Changesets writes packages/pokemon.js/CHANGELOG.md (that file ships to npm).
 * The root copy is what GitHub shows next to the other project docs.
 * Run automatically from the package `version` script.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const body = readFileSync(join(repo, 'packages/pokemon.js/CHANGELOG.md'), 'utf8');
const preface = `# Changelog

All notable changes to [\`@hum2a/pokemon.js\`](./packages/pokemon.js) are listed below. The same text lives in [\`packages/pokemon.js/CHANGELOG.md\`](./packages/pokemon.js/CHANGELOG.md), which is the copy published to npm. GitHub Release notes are generated from commits.

`;
writeFileSync(join(repo, 'CHANGELOG.md'), preface + body);
console.log('synced CHANGELOG.md from packages/pokemon.js/CHANGELOG.md');
