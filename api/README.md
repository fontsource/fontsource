# Fontsource API Worker

This is the current Fontsource API built on Cloudflare Workers. It serves font metadata and artifacts, builds missing packages, and collects download stats.

## Bindings

| Cloudflare service | What it does here |
| --- | --- |
| Workers | Handles API requests, scheduled download statistics, and queue messages. |
| Workers Cache | Keeps cacheable responses close to callers. |
| KV (`METADATA`) | Stores the confirmed package selection and frozen v5 compatibility data. |
| R2 (`FONTS`) | Stores generated font files and package archives. |
| R2 (`REGISTRY`) | Stores registry snapshots, published catalogs and original source fonts. |
| D1 (`STATS`) | Stores incremental npm and jsDelivr download history. |
| Queues (`STATS_QUEUE`) | Spreads stats refreshes across small, retryable package jobs. |
| Durable Objects (`ARTIFACT_BUILDER`) | Coordinates package builds so the same artifact is not built twice. |
| Containers | Build packages and upload the finished artifacts to R2. |

The bindings and schedules live in [`cloudflare.config.ts`](./cloudflare.config.ts).

## Development

Start Docker before building the API. Worker tests mock the artifact builder and run without Docker.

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
npm version's `fontsource` digest. It pins a compact registry summary, the
prepared artifact identity and the hash of its ordered manifest. Saved sets
need only the summary. The manifest supplies real faces,
formats, coverage, and ordered CSS entrypoints; these routes do not infer V6
outputs from the legacy catalog. Static desktop conversions still decode the
published WOFF2 bytes through the existing artifact builder.

Original v6 descriptors explicitly exporting both JSON files use those exact
files only when no registry pin exists. Version 5 keeps its existing catalog path. A missing, invalid, or unavailable V6
manifest fails explicitly rather than falling back to guessed outputs. Pinned
binary objects already in R2 keep their existing fast path and cache behavior.
Catalog Update derives variable axes from all bundles of the promoted manifest,
preferring upright defaults when styles differ. List and detail use that same selection.
The API and website use the same checked-in axis registry for step sizes. Open Graph names and weight labels use
promoted manifests when available; specimen text and licensing come from the registry.

Legacy catalog listing endpoints retain their V5 response shapes. Unpinned ZIPs,
saved sets and CDN `@latest` use verified promotions. A v6 range must match the
current promotion; `@5` and `@5.x` still use stable v5 inventory.

### Registry source cutover

Deploy the API before the website so the new reference pages work immediately.
`GET /v1/registry/families/:id/sources` reads the existing family record, including
pinned snapshots. No registry rewrite or catalog promotion is required.
`GET /v1/registry/sources/:sha256/download` serves the original as an attachment.
The immutable binary URL in `downloadUrl` must keep returning font bytes, not JSON:
cached pages, old snapshots and published builds still reference it.

The website falls back to the full family record on a source-list 404 so
either Worker can roll back independently. Before removing that fallback:

- Check the source list for a current and pinned family. Verify a family ZIP
  includes the originals and license, and open an optimizer link with an
  explicit source digest. Check a family preview and its coverage.
- Compare registry 404 and 5xx rates with the pre-cutover baseline. Investigate
  any `registry.sources.fallback` events in website logs: these indicate the
  full family succeeded after a source-list 404.
- Confirm the source-list route is available on every active API deployment
  and every API rollback target. If not, leave the fallback in place.

### Prepared previews

`REGISTRY/current.json` selects a registry revision. Its `artifacts` object
metadata pins the SHA-256 of that revision's complete `artifacts.json` index.
Only pointers predating that metadata use the old per-family selection in
`FONTS`. A broken selected index is an error, never permission to use stale
pointers. Exact artifact URLs remain independent of current discovery.
Deploy the compatible reader before enabling catalog promotion.

### Published packages

[Catalog Update](../registry/README.md) is the sole metadata writer. The Worker reads the catalog digest and versions together from `published_packages`, and verifies the selected R2 object before caching it. The v1 axis endpoint reads the selected registry snapshot with historical overrides. Missing data is an error, not a reason to fetch a different catalog from GitHub.

`GET /v1/packages` lists verified static and variable versions independently.
`GET /v1/packages/:id/:kind/:version` checks the immutable registry summary against
the exact v6 manifest and scope without consulting that index, so a package can be verified
before it is listed. `GET /v1/version/:id` includes prereleases; exact RC reads
and pinned CDN URLs work independently of promotion.

Full registry details belong to prepared previews, not published packages.
Deploy the website reader before the exact package API, and both before publishing
any v6 archives, including RCs. Readers must accept optional `metadata.attribution`.

Keep the v5 publication index in place until the API, catalog updater and website
have all been verified. After v6 promotion, roll back the index and search before
reverting to a v5-only reader.
