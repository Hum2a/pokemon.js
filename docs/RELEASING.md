# Releasing and deploying

pokemon.js is an npm workspaces monorepo. `@hum2a/pokemon.js` is the only package that gets published. The docs site is a private workspace deployed as the Cloudflare Worker `pokemonjs`.

Publishing is on demand from [`.github/workflows/release.yml`](../.github/workflows/release.yml). Docs deploys stay on [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml) and are not part of a release.

## How a release works

1. On GitHub: **Actions** → **Release** → **Run workflow** on `main`. Choose `patch` (the default), `minor`, or `major`. **dry run** runs the same steps and then stops before `npm publish`, the push, and the GitHub Release.
2. The workflow checks out full history, installs with `npm ci` on Node 22, and runs `build`, `test`, and `lint`.
3. It refuses to continue when the worktree is dirty, or when the bumped version is already on npm.
4. `npm version` bumps `packages/pokemon.js` only (the docs workspace is private). The job writes a `## <version>` section into `packages/pokemon.js/CHANGELOG.md` from the commit subjects since the previous tag, copies that file to the root changelog, commits the bump, and tags `v<version>`. If that tag is already on `HEAD` and the version is not on npm (a previous run pushed, then failed to publish), it keeps that version instead of bumping again. If the tag is on `HEAD`, the version is already on npm, and the GitHub Release is missing, it only creates the release.
5. It fetches `origin/main` and stops if this run is not based on current `main`. It then pushes the commit and tag together (`git push --atomic`) **before** publishing. A rejected push publishes nothing.
6. `scripts/release-publish.mjs` publishes `@hum2a/pokemon.js` with provenance (`--access public`). Trusted publishing is tried first. If npm rejects that and the `NPM_TOKEN` secret is set, it retries with the token. The job then opens a GitHub Release for that tag with generated notes.

A normal push to `main` still runs **Deploy docs**, which builds `docs/` and deploys the Worker. The release job pushes with the default `GITHUB_TOKEN`, and that push does not trigger other workflows, so a release does not by itself deploy the docs. Pull-request CI does not publish.

`0.1.0` is already published on npm (alongside the earlier `0.0.0-stage`) and tagged `v0.1.0` at the commit that produced the published package (`55e326a`), with a matching GitHub Release. The next workflow run bumps past it (a `patch` run publishes `0.1.1`). The one-time setup below is kept for reference.

GitHub Release notes are generated from commits since the previous tag. Changeset files are not consumed by any workflow, and a pull request does not need one.

## Why this shape

- The docs package must never be versioned or published. The workflow bumps `@hum2a/pokemon.js` with `npm version -w` and never publishes the private docs workspace.
- One workflow publishes. The previous Changesets-on-push release job lived in this same `release.yml` and has been replaced by the manual bump, so a push to `main` no longer opens a version pull request or publishes.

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

The workflow filename is the file name only, not `.github/workflows/release.yml`. The release job does not set a GitHub Environment, so the environment field stays blank. The job requests `id-token: write` and `contents: write`, and runs on `ubuntu-latest` (a GitHub-hosted runner, which trusted publishing requires). It installs `npm@^11.5.1` because trusted publishing and provenance need npm 11.5.1 or newer.

Provenance is requested with `NPM_CONFIG_PROVENANCE=true`. On a trusted publish, npm attaches the provenance attestation to the version.

The npm CLI equivalent (`npm trust github @hum2a/pokemon.js --file release.yml --repo Hum2a/pokemon.js --allow-publish`) needs an interactively browser-authenticated npm session: using the `NPM_TOKEN` secret non-interactively fails with `EOTP`.

Current status (2026-12-24): the GitHub Actions trusted publisher is configured on npm for workflow `release.yml` in `Hum2a/pokemon.js`, with `publish` and `stage publish` permissions. `NPM_TOKEN` remains as a fallback until a real release confirms the OIDC publish path; remove the secret afterward if desired.

### 3. Workflow permissions

GitHub → **Settings** → **Actions** → **General** → **Workflow permissions**: Read and write permissions. The release workflow's own `permissions` block asks for `contents: write` and `id-token: write`. The repository setting has to allow at least that.

The workflow pushes the version commit to `main` with the default `GITHUB_TOKEN`, and it does that before `npm publish`. If `main` is protected so that Actions cannot push (required pull request, or a ruleset that does not allow the Actions app), that push fails and nothing is published. There is no personal-access-token bypass. A dry run does not push, so it cannot prove this access. Before the first real release, confirm in the branch ruleset that the GitHub Actions app may push to `main`. If a run pushes and then fails to publish, run the workflow again: the existing `v<version>` tag on `HEAD` is published without a further bump.

### 4. Fallback: `NPM_TOKEN`

Use this only if trusted publishing is not configured yet (including the first publish, if you would rather publish from Actions than from a laptop).

npm → **Access Tokens** → **Generate Token** → **Granular Access Token**:

- Packages and scopes: `@hum2a/pokemon.js` (read and write). For the very first publish, before the package exists, the token has to be allowed to publish new packages under `@hum2a`.
- Bypass two-factor authentication for automation. A granular token that still requires an OTP cannot be used from Actions.
- Expiration is capped (granular tokens, currently 90 days). Classic tokens are no longer usable.

Store it as the Actions secret **`NPM_TOKEN`**.

`scripts/release-publish.mjs` tries OIDC first. It removes `NPM_TOKEN` and `NODE_AUTH_TOKEN` from the environment and strips `//registry.npmjs.org/:_authToken=` from the npmrc `actions/setup-node` actually writes (`NPM_CONFIG_USERCONFIG`), because that line makes npm skip OIDC even when the token is empty. If the OIDC attempt fails with an authentication error and `NPM_TOKEN` is present, the script retries with `NODE_AUTH_TOKEN` and still asks for provenance. A configured token does not replace a working trusted publisher. It is only used when the OIDC attempt fails.

After the trusted publisher in step 2 works, delete `NPM_TOKEN` if you do not want that fallback. Leaving it set means a failed OIDC attempt can still publish with the long-lived token.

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
- Require status checks to pass: **`check`**, **`package (Node 18)`**, **`package (Node 20)`**, **`package (Node 22)`**. Those are the CI jobs. Do not require **Deploy docs** or **Release**. Release is `workflow_dispatch` only, and Deploy docs runs on `main`, so requiring either on pull requests blocks every merge.
- The release workflow pushes the version commit straight to `main`. A rule that forbids pushes from Actions will fail that step. See the workflow-permissions section above.

Current status (2026-12-24): this repository is under the personal account `Hum2a`, where GitHub does not allow listing the GitHub Actions integration as a ruleset bypass actor. A ruleset named **Protect main history** is active for branch deletion and non-fast-forward pushes only.

### Enabling the PR + status-check ruleset

Pick one of these paths:

1. **Organization move (no extra token).** Transfer the repo to an organization, add a `main` ruleset requiring a pull request and the four CI checks above, and list the **GitHub Actions** integration as a bypass actor so the Release workflow can still push its version commit.
2. **Bypass PAT (`RELEASE_TOKEN`).** Create a fine-grained personal access token for the repository owner with **Contents: Read and write** and **Metadata: Read**, with an expiry you are willing to rotate. Store it as the Actions secret `RELEASE_TOKEN` (Settings → Secrets and variables → Actions). `release.yml` checks out with `secrets.RELEASE_TOKEN || github.token`, so the version commit/tag push uses that admin identity. Then add the `main` ruleset requiring a pull request and the four CI checks, with **Repository admin** as the bypass actor (administrators can always bypass, while normal pushes by other actors need a PR and green CI). The PAT can push the release commit and tag; retirement/rotation is manual when the token expires.

After either path, run **Release** with `dry_run: false` only when ready to publish, and confirm the version commit and tag land on `main`.

## Showdown data

Vendored data is refreshed by [`.github/workflows/data-refresh.yml`](../.github/workflows/data-refresh.yml) (Mondays 07:00 UTC, and `workflow_dispatch` with an optional git ref). A read-only job clones `cRz-Shadows/pokemon-showdown`, copies the data files, and runs the tests. Those tests compile the vendored TypeScript, so that job is the one that executes the upstream files, and its token cannot push. A second job unpacks the tested tarball and opens a pull request when the snapshot changed. It does not publish.

## Social preview

GitHub does not pick up a file in the repo as the social card. After this lands, upload [`.github/social-preview.png`](../.github/social-preview.png) under **Settings → General → Social preview**. The same image is the README banner and `docs/public/og.png`.

## What not to commit

`CLOUDFLARE_API_TOKEN`, `NPM_TOKEN`, `.env`, and Wrangler `.dev.vars` stay out of git. `.gitignore` already covers the env files.
