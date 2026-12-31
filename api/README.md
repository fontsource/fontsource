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

Family list and detail use the same published facets. Detail includes exact
`packages` versions and a compatibility `variants` map for single-file static
faces. Only WOFF2 is guaranteed. Use the package manifest for slices, alternative
sources and variable faces.
Unpinned ZIPs,
saved sets and CDN `@latest` use verified promotions. A v6 range must match the
current promotion; `@5` and `@5.x` still use stable v5 inventory.

### Families and original sources

Use `GET /v1/families/:id` for original sources and licensing. Read
`/v1/sources/:sha256` for bytes or append `/download` for an attachment.
Public metadata selects the current snapshot. The Worker derives the public
family record from the existing build record, including on older snapshots.

For reproducible builds, read `GET /v1/registry/revision` once. Pass its
`revision` as a query parameter to `/v1/registry/families`,
`/v1/registry/families/:id` and `/v1/registry/subsets/:id`. Verify
`X-Registry-Revision` on each response, including 304s. An unpinned first
read can also establish the revision for subsequent reads. Only the uncached
revision endpoint should be used to check whether a build is still current.

Frozen builds and archived family records still reference the original registry
source, preview, capabilities and symbol URLs. Keep those links working without
redirects.

### Prepared previews

`REGISTRY/current.json` selects a registry revision. Its `artifacts` object
metadata pins the SHA-256 of that revision's complete `artifacts.json` index.
Only pointers predating that metadata use the old per-family selection in
`FONTS`. A broken selected index is an error, never permission to use stale
pointers. Exact artifact URLs remain independent of current discovery.
Deploy the compatible reader before enabling catalog promotion.

### Published packages

[Catalog Update](../registry/README.md) is the sole metadata writer. The Worker reads the catalog digest and versions together from `published_packages`, and verifies the selected R2 object before caching it. The v1 axis endpoint reads the selected registry snapshot with historical overrides. Missing data is an error, not a reason to fetch a different catalog from GitHub.

`GET /v1/pairings/:id` returns up to four companions for each use of the
selected family. `heading` lists body fonts; `body` lists heading fonts or is
null for heading-only families. Pass `language=en` (explicit) or
`preferred=en` (fall back to the family's sample), plus an optional `weight`
and `italic=1`. Unavailable selections have no companions. Use
`view=candidates` for longer lists with coverage; filter custom text locally.
The Worker only selects stored rankings and the pinned files needed for the
public specimen. Missing families or pre-pairing releases return 404.

`GET /v1/packages` lists verified static and variable versions independently.
`GET /v1/packages/:id/:kind/:version` checks the immutable registry summary against
the exact v6 manifest and scope without consulting that index, so a package can be verified
before it is listed. `GET /v1/version/:id` includes prereleases; exact RC reads
and pinned CDN URLs work independently of promotion.

Full registry details belong to prepared previews, not published packages.
Deploy the website reader before the exact package API, and both before publishing
any v6 archives, including RCs. Readers must accept optional `metadata.attribution`.

Refresh the catalog before deploying the v6-only reader. Roll back the reader
before restoring an older selection. Keep the frozen `METADATA` key `catalog`
only for explicit version 5 CDN requests. Recover its original bytes from
`font-files` commit `a28051ce770906e5d1db643df31be8782c883c78:metadata/fontsource.json`
(SHA-256 `a400f2cb8f3cef2c2e47cf7f7fca299ee60a67b5bc4a9aec126e6ed443d78881`).
