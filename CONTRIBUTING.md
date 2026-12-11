# Contributing to pokemon.js

Thanks for looking. The repository is an npm workspaces monorepo:

- `packages/pokemon.js` is the published package, `@hum2a/pokemon.js`
- `docs/` is the Vite site at [pokemonjs.humza.website](https://pokemonjs.humza.website). It is not published.

## Setup

CI runs the package tests and build on Node 18, 20, and 22. Lint, typecheck, the docs build, and the size check run on Node 22. The published package runs on Node 18 or newer.

```bash
npm ci
npm test
npm run lint
npm run typecheck
npm run build
npm run docs:dev
```

`npm test`, `npm run typecheck`, and `npm run build` regenerate `packages/pokemon.js/src/generated` from the vendored Showdown snapshot. That directory is gitignored.

## Pull requests

- Open a pull request against `main`. The CI workflow lints, typechecks, tests, builds the package and the docs, and checks the tree-shaken bundle size.
- Describe a user-facing change in the pull request. The release workflow does not read Changesets. GitHub Release notes are generated from commits.

- Keep the public API typed. New data should come from the Showdown snapshot rather than a hand-written table, unless it is derived (matchups, tags, sprite URLs).
- The calc entry point stays a thin wrapper around `@smogon/calc`. The battle entry point stays a thin wrapper around `@pkmn/sim`. Don't reimplement those engines.

## Refreshing Showdown data

Locally, from a checkout of [cRz-Shadows/pokemon-showdown](https://github.com/cRz-Shadows/pokemon-showdown) or any other `smogon/pokemon-showdown` fork. The script records that checkout's `origin` remote. Set `SHOWDOWN_REPOSITORY` when the checkout has no `origin`.

```bash
SHOWDOWN_REVISION="$(git -C /path/to/pokemon-showdown rev-parse HEAD)" \
  npm run sync-data -- /path/to/pokemon-showdown
npm test
```

`SHOWDOWN_REVISION` updates `packages/pokemon.js/vendor/showdown/README.md` and `packages/pokemon.js/vendor/showdown/SOURCE`. Leave it unset and the script only copies files. Run the command from the repository root.

You can also run the **Refresh Showdown data** workflow (`workflow_dispatch`, or the Monday schedule). It opens a pull request. Call out a snapshot change in that pull request if it should show up in the next release notes.

## Releasing

Maintainers cut a release from the Actions tab: **Release** → **Run workflow**, then choose `patch`, `minor`, or `major`. A dry run skips the npm publish, the push to `main`, and the GitHub Release.

One-time npm setup: package **Settings** → **Trusted publisher** → **GitHub Actions**, owner `Hum2a`, repository `pokemon.js`, workflow filename `release.yml`. The Cloudflare secrets, the `NPM_TOKEN` fallback, and branch protection are in [docs/RELEASING.md](./docs/RELEASING.md).

## Conduct and security

[Code of Conduct](./CODE_OF_CONDUCT.md) · [Security policy](./SECURITY.md)
