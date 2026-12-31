# Releasing the clients

1. Change the client. A new API field goes in `node/index.d.ts` (the Python client returns plain dicts, so it needs no change for new fields).
2. Bump `version` in `node/package.json` or `python/pyproject.toml`.
3. Merge to `main`. `.github/workflows/publish.yml` tests and publishes every client whose version is not on its registry yet.

No tokens: npm and PyPI trust `publish.yml` in this repository (trusted publishing). Renaming the workflow file or the repository breaks that; update the trusted publisher on npmjs.com and pypi.org to match.

`check-types.mjs` runs in the tests on every push and daily. It fails when the live OpenAPI (`https://connect.forexizer.com/openapi.json`) has a field the Node types lack. To publish again by hand: Actions → Publish → Run workflow.
