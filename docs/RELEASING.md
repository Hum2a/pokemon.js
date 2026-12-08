# Releasing and deploying

pokemon.js is an npm workspaces monorepo. `@hum2a/pokemon.js` is the only package that gets published. The docs site is a private workspace deployed as the Cloudflare Worker `pokemonjs`.

This follows the same shape as [bombaclart.js](https://github.com/Hum2a/bombaclart.js): GitHub Actions, Wrangler, and npm provenance. Versioning uses Changesets because this repo publishes one package out of a workspace and does not use conventional commits. [release-please](https://github.com/googleapis/release-please) is a better fit when every commit message is the release note. Here a contributor adds a short changeset, and the release workflow turns those files into one pull request.

## How a release works

1. A pull request that changes published behaviour includes a changeset (`.changeset/*.md`), created with `npm run changeset`.
2. Merging it to `main` runs [`.github/workflows/release.yml`](../.github/workflows/release.yml). The Changesets action opens or updates a pull request titled **chore: version packages**. That PR bumps `packages/pokemon.js/package.json`, rewrites `packages/pokemon.js/CHANGELOG.md` and the root `CHANGELOG.md`, and deletes the consumed changeset files.
3. Merging the version PR runs the workflow again. There is nothing left to version, so it publishes `@hum2a/pokemon.js`, pushes a git tag, and creates a GitHub Release from the changelog.
4. A push to `main` also runs [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml), which builds `docs/` and deploys the Worker.

The two workflows are independent, and pull-request CI does neither:

- **Deploy docs** stops at the credential check when `CLOUDFLARE_API_TOKEN` or `CLOUDFLARE_ACCOUNT_ID` is missing, and deploys nothing.
- **Release** does not need npm credentials to open or update the version pull request. npm auth is only required when there is nothing left to version and the workflow tries to publish. Until trusted publishing or `NPM_TOKEN` is set, that publish step fails and nothing is published. A push that still has pending changesets can open the version pull request with no npm auth.

`0.1.0` is in the tree and has never been published. The first successful publish of that version is the initial release. After it is on npm, a `main` push with no pending changeset publishes nothing.

## Why Changesets

- The docs package must never be versioned or published. `.changeset/config.json` ignores `@pokemonjs/docs`.
- The release unit is a pull request with an explicit semver bump, which matches a library that is still pre-1.0 and does not require conventional commits.
- `changesets/action` is the piece that opens the version PR, tags, and opens the GitHub Release. The publish command is `scripts/release-publish.mjs`.

## One-time npm setup

Trusted publishing is the path to keep. It needs the package to exist on npm first, because the trusted-publisher setting lives on the package page.

### 1. Publish 0.1.0 once, from your machine

```bash
npm login
npm ci
npm publish --access public -w @hum2a/pokemon.js
```

`publishConfig.access` is already `public`. The `prepublishOnly` script builds and tests before the upload.

### 2. Add the trusted publisher

On npm: package `@hum2a/pokemon.js` → **Settings** → **Trusted Publisher** → **GitHub Actions**.

| Field | Value |
| --- | --- |
| Organization or user | `Hum2a` |
| Repository | `pokemon.js` |
| Workflow filename | `release.yml` |
| Environment name | leave empty |

The workflow filename is the file name only, not `.github/workflows/release.yml`. The release job does not set a GitHub Environment, so the environment field stays blank. The job requests `id-token: write` and runs on `ubuntu-latest` (a GitHub-hosted runner, which trusted publishing requires). It upgrades npm to `^11.5.1` because trusted publishing and provenance need that CLI.

Provenance is requested with `NPM_CONFIG_PROVENANCE=true`. On a trusted publish, npm attaches the provenance attestation to the version.

### 3. Let Actions open the version pull request

GitHub → **Settings** → **Actions** → **General**:

- **Workflow permissions**: Read and write permissions. The release workflow's own `permissions` block asks for `contents: write`, `pull-requests: write`, and `id-token: write`. The repository setting has to allow at least that.
- **Allow GitHub Actions to create and approve pull requests**: on. Without it, the version PR is never opened.

### 4. `RELEASE_GITHUB_TOKEN` so the version pull request runs CI

Pushes and pull requests made with the default `GITHUB_TOKEN` do not trigger other workflows. The version pull request would open with no CI, and a branch rule that requires the CI checks could not be satisfied.

Create a fine-grained personal access token (or a GitHub App installation token) for `Hum2a/pokemon.js` with **Contents: Read and write** and **Pull requests: Read and write**. Store it as the Actions secret **`RELEASE_GITHUB_TOKEN`**. The release workflow uses it for `changesets/action` when it is set, and falls back to `GITHUB_TOKEN` when it is not. The token's owner has to be allowed to trigger Actions on this repository.

### 5. Fallback: `NPM_TOKEN`

Use this only if trusted publishing is not configured yet (including the first publish, if you would rather publish from Actions than from a laptop).

npm → **Access Tokens** → **Generate Token** → **Granular Access Token**:

- Packages and scopes: `@hum2a/pokemon.js` (read and write). For the very first publish, before the package exists, the token has to be allowed to publish new packages under `@hum2a`.
- Bypass two-factor authentication for automation. A granular token that still requires an OTP cannot be used from Actions.
- Expiration is capped (granular tokens, currently 90 days). Classic tokens are no longer usable.

Store it as the Actions secret **`NPM_TOKEN`**.

`scripts/release-publish.mjs` tries OIDC first, with `NPM_TOKEN` and `NODE_AUTH_TOKEN` removed from the environment, because npm skips OIDC when either variable is set. If that attempt fails with an authentication error and `NPM_TOKEN` is present, it retries with the token and still asks for provenance. A configured token does not replace a working trusted publisher. It is only used when the OIDC attempt fails.

After the trusted publisher in step 2 works, delete `NPM_TOKEN` if you do not want that fallback. Leaving it set means a failed OIDC attempt can still publish with the long-lived token.

Do not set `registry-url` on `actions/setup-node` in the release workflow. That writes `//registry.npmjs.org/:_authToken=` into `.npmrc`, and npm then treats auth as token-based even when the token is empty.

## Cloudflare

Actions secrets, on this repository (repo secrets, not the ones on bombaclart.js, unless you use organization secrets):

| Secret | Value |
| --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | `e6d408ebc85e159e6e22ee963641d342` |
| `CLOUDFLARE_API_TOKEN` | token below |

Create the token at [dash.cloudflare.com/profile/api-tokens](https://dash.cloudflare.com/profile/api-tokens). The **Edit Cloudflare Workers** template is the starting point. Limit it to account `e6d408ebc85e159e6e22ee963641d342` and the zone for `humza.website`.

Permissions the deploy actually needs:

| Scope | Why |
| --- | --- |
| Account → Workers Scripts → Edit | Upload the `pokemonjs` Worker |
| Account → Account Settings → Read | Wrangler checks the account id |
| Zone → Zone → Read | The custom domain `pokemonjs.humza.website` |
| Zone → Workers Routes → Edit | Attach that custom domain |

`docs/wrangler.jsonc` enables Workers observability. If the deploy fails asking for it, add Account → Workers Observability → Edit (or Workers Tail → Read, depending on what the dashboard shows) and re-run the workflow.

`npm run docs:deploy` from a laptop still works if you are logged in with Wrangler. The workflow is the production path: push to `main`, or **Run workflow** on Deploy docs.

The workflow fails immediately, with a message, when either secret is missing. Nothing is deployed in that case.

## Branch protection

Suggested rule for `main` (Settings → Branches → Add branch ruleset, or a classic protection rule):

- Require a pull request before merging.
- Require status checks to pass: **`check`**, **`package (Node 18)`**, **`package (Node 20)`**, **`package (Node 22)`**. Those are the CI jobs. Do not require **Deploy docs** or **Release**. They run on `main` only, so requiring them on pull requests blocks every merge.
- Keep the version-PR branch (`changeset-release/main`) mergeable by the same checks. Merging it is what publishes.

## Showdown data

Vendored data is refreshed by [`.github/workflows/data-refresh.yml`](../.github/workflows/data-refresh.yml) (Mondays 07:00 UTC, and `workflow_dispatch` with an optional git ref). A read-only job clones `cRz-Shadows/pokemon-showdown`, copies the data files, and runs the tests. Those tests compile the vendored TypeScript, so that job is the one that executes the upstream files, and its token cannot push. A second job unpacks the tested tarball and opens a pull request when the snapshot changed. It does not publish.

## Social preview

GitHub does not pick up a file in the repo as the social card. After this lands, upload [`.github/social-preview.png`](../.github/social-preview.png) under **Settings → General → Social preview**. The same image is the README banner and `docs/public/og.png`.

## What not to commit

`CLOUDFLARE_API_TOKEN`, `NPM_TOKEN`, `RELEASE_GITHUB_TOKEN`, `.env`, and Wrangler `.dev.vars` stay out of git. `.gitignore` already covers the env files.
