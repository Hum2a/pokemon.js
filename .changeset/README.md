# Changesets

This directory is leftover Changesets config. The release workflow does not read these files. Release notes come from commits, via the GitHub Release for the version tag. `config.json` stays so `npm run changeset` still runs if someone wants a local note. Do not add a changeset for a pull request.

The docs site (`@pokemonjs/docs`) is private and ignored. It is not published and does not get a version bump.

See [docs/RELEASING.md](../docs/RELEASING.md).
