# Security policy

## Supported versions

| Version | Supported |
| --- | --- |
| 0.1.x (once published) | Yes |
| Anything older | No |

`@hum2a/pokemon.js` has not been published yet. Until 0.1.0 is on npm, report issues against `main`.

## Reporting a vulnerability

Please report privately through [GitHub Security Advisories](https://github.com/Hum2a/pokemon.js/security/advisories/new).

Do not open a public issue for a vulnerability, and do not publish an exploit against the docs site or the package.

What we care about:

- The docs Worker at `pokemonjs.humza.website` (static assets; there is no account system)
- Supply-chain risk in the release workflow (npm trusted publishing, the optional `NPM_TOKEN`)
- Unexpected code execution through the battle or calc entry points when they are given untrusted team text

Pokémon Showdown battle simulation and the damage calculator are game engines. A team paste that makes a battle slow or throws is a bug, and a public issue is the right place for it, unless it crosses into something that should stay private.

We will acknowledge a private report, and we will credit you in the release notes if you want that.

## Secrets

The repository does not ship credentials. Production deploys use `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. npm releases use GitHub OIDC, with `NPM_TOKEN` only as a fallback. Those live in GitHub Actions secrets, not in the tree. See [docs/RELEASING.md](./docs/RELEASING.md).
