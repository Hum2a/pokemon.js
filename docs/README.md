# pokemon.js docs

The docs, Pokédex and playground site for pokemon.js, live at https://pokemonjs.humza.website.

It's a Vite + React + Tailwind v4 app that imports the package straight from `../packages/pokemon.js/src`.

```bash
npm install          # from the repo root
npm run docs:dev     # http://localhost:5173
npm run docs:build
npm run docs:deploy  # wrangler deploy → Worker "pokemonjs" on pokemonjs.humza.website
```

Pushes to `main` deploy the same Worker through `.github/workflows/deploy.yml`, once `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are set. The token scopes and the npm release setup are in [RELEASING.md](./RELEASING.md).
