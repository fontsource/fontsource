# Fontsource API Worker

This is the current Fontsource API built on Cloudflare Workers. It serves font metadata and artifacts, builds missing packages, and collects download stats.

## Bindings

| Cloudflare service | What it does here |
| --- | --- |
| Workers | Handles API requests, scheduled refreshes, and queue messages. |
| Workers Cache | Keeps cacheable responses close to callers. |
| KV (`METADATA`) | Stores the font catalog, axis registry, and public metadata. |
| R2 (`FONTS`) | Stores generated font files and package archives. |
| R2 (`REGISTRY`) | Stores registry snapshots and original source fonts. |
| D1 (`STATS`) | Stores incremental npm and jsDelivr download history. |
| Queues (`STATS_QUEUE`) | Spreads stats refreshes across small, retryable package jobs. |
| Durable Objects (`ARTIFACT_BUILDER`) | Coordinates package builds so the same artifact is not built twice. |
| Containers | Build packages and upload the finished artifacts to R2. |

The bindings and schedules live in [`wrangler.toml`](./wrangler.toml).

## Development

Install dependencies from the repository root, then start the worker:

```sh
pnpm install
cd api
pnpm dev
```

Useful checks:

```sh
pnpm test
pnpm typecheck
pnpm build
```

### V6 package output manifests

CSS and font-file routes for package major versions 6 and later read the exact
npm version's `manifest.json` through jsDelivr. The manifest supplies real faces,
formats, coverage, and ordered CSS entrypoints; these routes do not infer V6
outputs from the legacy catalog. Static desktop conversions still decode the
published WOFF2 bytes through the existing artifact builder.

Version 5 keeps its existing catalog path. A missing, invalid, or unavailable V6
manifest fails explicitly rather than falling back to guessed outputs. Pinned
binary objects already in R2 keep their existing fast path and cache behavior.
Legacy catalog listing endpoints retain their V5 response shapes. ZIP downloads
resolve both npm scopes independently and archive actual package files.

### Published packages

`GET /v1/packages` lists verified static and variable versions.
[Catalog Update](../.github/workflows/catalog.yml) writes the legacy catalog and
publication index to KV from the same font-files commit. A cold miss reads
upstream. The scheduled refresh updates only the axis registry.

`GET /v1/packages/:id/:kind/:version` reads an exact V6 manifest and frozen
metadata for a `static` or `variable` package. It bypasses the index so font-files
can verify a package before listing it.

### How the catalog fits together

| Data | Owner | Answers |
| --- | --- | --- |
| Source registry | Registry pipeline | What is this font and how can it be built? |
| `published.json` | Font Files reconciliation | Which verified static and variable versions are available? |
| Versioned `manifest.json` and `metadata.json` | Published package | What did this exact build contain? |

A registry entry alone does not make a font available for installation. The
publication index selects versions; V6 consumers use those versions' manifests
for filenames, CSS entrypoints, and subsets. V5 consumers retain the legacy
metadata path because those packages have no output manifest. Static and variable
packages can have different versions, including a V5/V6 mix.

For the first rollout, commit the publication index before deploying the
package API. Review the [dry run](../registry/README.md#local-checks) before
replacing Algolia records, then refresh search before deploying the website.

To retry a failed refresh, run [Catalog Update](../.github/workflows/catalog.yml)
with `search`. This replaces the search index without republishing fonts.
