# Registry

Fontsource’s registry records which source fonts, variants, and subsets each family distributes. This repository stores the metadata and licenses in [`data/`](./data/), not the font binaries.

## Reproduce a snapshot

Use the four repositories and exact commits in
[`data/upstreams.json`](./data/upstreams.json). The generator needs full Git
history to determine when each source changed.

Run from the repository root:

```sh
pnpm --filter '@fontsource-utils/registry' generate \
  <google-fonts-repo> <commit> <google-icons-repo> <commit> \
  <nam-files-repo> <commit> <font-files-repo> <commit>
pnpm --filter '@fontsource-utils/registry' validate
```

NAM supplies named repertoires and CJK slice strategies. For mixed text/emoji families whose emoji slices are missing from NAM, `data/google-web/` holds reviewed snapshots of the numbered faces from Google's modern CSS2 response. Refresh them deliberately with `node registry/scripts/google-emoji.ts <google-fonts-checkout> registry/data`, then regenerate and review the package outputs. Weekly sync replays those files offline; each definition records its request URL and response SHA-256. Only ranges are imported, not Google font binaries. The standalone static `emoji` import uses the union of that family’s numbered ranges. Emoji-only distributions remain unsliced; a new family mixing CJK slicing and emoji requires review.

Sync generates `data/families/<provider>/<id>/distribution.json` from current source files, including weights, styles and axis bundles. Google’s current subset declarations and available definitions determine its named imports and slicing. A still-available default subset keeps its priority. Custom families may specify a character selection; otherwise they use the full font.

Coverage, features, variants and subsets can shrink as well as grow. Ambiguous source selections leave the previous family intact and retry on the next sync. The dedicated font-files check rejects ambiguous submissions. Invalid metadata, licensing and missing required definitions remain errors. See the [schema](./scripts/schema.ts) and [validator](./scripts/validator.ts).

## Web package behavior

For subsetted Google families, aggregate stylesheets include an `extra` face when the source maps characters outside the named subsets and web slices used by that stylesheet. Its `unicode-range` covers only those remaining characters, so text covered by the existing faces does not fetch the extra file. This preserves codepoint coverage, not shaping across separate fonts. Explicit `--text` builds and curated custom selections stay limited to the requested characters.

Named imports follow current declarations. Single Day, Song Myung, Stylish and Sunflower now serve Latin characters through their aggregate stylesheets rather than separate `latin.css` imports.

Web packages use the pinned subsetter’s shaping defaults and retain lining, oldstyle, proportional and tabular numerals when the source provides them. Generated CSS does not turn these features on. Other discretionary alternates are not guaranteed in a web subset; original font files retain the full upstream feature set.

Akshar’s `ctrs.css` and `full.css` retain both `CTRS` and `wght`; the root and `wght.css` remain weight-only. For optical-size-only families such as Ballet, Jaro and Hedvig Letters Serif, use `opsz.css` instead of `standard.css`.

## Catalog updates

[Catalog Update](../.github/workflows/catalog.yml) runs on registry and processor
changes, notifications from font-files, and a weekly schedule. For a manual run,
choose the operation that matches the change:

| Operation | What it does |
| --- | --- |
| `font-files` | Sync changed or deleted `sources/` directories since the last recorded font-files commit. |
| `sync` | Update all providers and check the full catalog. Runs weekly. |
| `registry` | Apply changes on `main` without fetching providers. |
| `search` | Refresh API metadata and search without building fonts or publishing to npm. |
| `artifacts` | Check the live snapshot or enter space-separated IDs in `fonts`. Uploads are off by default. |

The default build skips `unifontex` because its BASE table fails subsetting.
To retest it, run `artifacts` with `fonts` set to `unifontex`.

### Promotion and retries

Both source syncs validate the registry before committing to `main`. The archive
reuses verified originals and compares family and subset hashes with the live
snapshot. A license or description change also requires a new build because
the manifest includes that metadata.

Each build shard uploads its files before handing off the family pointers.
Promotion waits for all shards. The workflow runs `archive --stage` before
builds and `archive --promote` afterward. A direct `archive --publish` makes
the snapshot live without waiting for builds.

Maintenance builds (`artifacts`) never promote a registry snapshot or refresh
search.

- **Build failed:** retry failed jobs. If the live revision changed, start a fresh run.
- **Search failed:** run `search` against the promoted registry and latest
  font-files indexes. Do not repeat the npm release.

Search includes only verified versions from `metadata/published.json`. V5 packages
use legacy metadata and V6 packages use their exact manifests. The job prepares
all records before writing API metadata to KV, replacing the Algolia index, and
invalidating the website search cache, in that order.

Archive and build uploads require R2 access to both buckets. Search needs
`ALGOLIA_ADMIN_KEY` and Cloudflare KV write access to API `METADATA` and website
`ALGOLIA`. The [font-files notification](https://github.com/fontsource/font-files/blob/main/scripts/PUBLISHED.md)
needs Actions write access to this repository.

### Local checks

Check all families in a temporary copy, or update the local registry from the
changes since the font-files commit in `data/upstreams.json`:

```sh
pnpm --dir registry run check:font-files /path/to/font-files
pnpm --dir registry run sync:font-files /path/to/font-files
```

Both commands need full Git history. Only pass `--sparse` to `sync:font-files`
on a disposable clone: it resets the sparse checkout to the changed families.

Preview search records and build one family without uploading:

```sh
pnpm --filter '@fontsource-utils/core' build
node registry/scripts/search.ts /path/to/font-files/metadata > records.json

pnpm --filter '@fontsource-utils/registry' artifacts abel \
  --inputs /tmp/font-inputs --out /tmp/font-artifacts
```

Use `--revision` and a fresh input directory to select another snapshot.
Catalog Update uses `--skip-current` to skip downloads and compilation when
the live family pointer already matches. Omit it to verify each object on upload.

Artifact IDs combine the family and subset records with a processor fingerprint.
It covers the build profile, Node version, compiled core and its runtime
dependencies, the family builder, and manifest generation and serialization.
Add new build inputs to `processorIdentity` in [the builder](./scripts/build-artifacts.ts).
Validation and uploads do not affect artifact IDs.

## Compare package output

The [font package plan](../.github/workflows/font-release.yml) compares prepared
artifacts with the package baseline. It does not publish packages.

Before promoting a package, compare an unpacked named static or variable face with the equivalent Google CSS2 response:

```sh
pnpm --dir registry compare-google-web /tmp/candidate/variable/roboto-serif --entry full.css --subset latin --baseline /tmp/unpacked-v5 > parity.json
```

The optional baseline is the corresponding unpacked promoted package. Removed root CSS imports, missing Google layout tags or tables, and different axes fail the comparison. The report records both file hashes, byte sizes and cmaps for review; raw cmap differences alone do not establish family-wide glyph loss. The Google response is live: retain the report with the release candidate. Sliced bundles, shaping, browser requests and original-source fidelity require separate checks.

See [`package.json`](./package.json) for the other registry commands, including `check:font-files`, `typecheck`, and `test`.
