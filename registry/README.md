# Registry

Fontsource’s registry records which source fonts, variants, and subsets each family distributes. This repository stores the metadata and licenses in [`data/`](./data/), not the font binaries.

## Sync and validate

[Catalog Update](../.github/workflows/catalog.yml) runs a weekly sync that generates and validates the registry before committing changes to `main`. To reproduce a snapshot locally, use the four repositories and exact commits in [`data/upstreams.json`](./data/upstreams.json). Use full Git history; the generator needs it to determine when each source changed.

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

## Build and release

For subsetted Google families, aggregate stylesheets include an `extra` face when the source maps characters outside the named subsets and web slices used by that stylesheet. Its `unicode-range` covers only those remaining characters, so text covered by the existing faces does not fetch the extra file. This preserves codepoint coverage, not shaping across separate fonts. Curated custom selections stay limited to the requested characters.

Named imports follow current declarations. Single Day, Song Myung, Stylish and Sunflower now serve Latin characters through their aggregate stylesheets rather than separate `latin.css` imports.

Web packages use the pinned subsetter’s shaping defaults and retain lining, oldstyle, proportional and tabular numerals when the source provides them. Generated CSS does not turn these features on. Other discretionary alternates are not guaranteed in a web subset; original font files retain the full upstream feature set.

Akshar’s `ctrs.css` and `full.css` retain both `CTRS` and `wght`; the root and `wght.css` remain weight-only. For optical-size-only families such as Ballet, Jaro and Hedvig Letters Serif, use `opsz.css` instead of `standard.css`.

Catalog Update archives snapshots for the API and builds web assets from that same revision. Choose `sync` for all providers, `font-files` for community changes, or `registry` to archive main without syncing. For maintenance, `artifacts` uses the live snapshot and uploads only when requested. To build web assets for one family from a snapshot without uploading anything:

```sh
pnpm --filter '@fontsource-utils/registry' artifacts abel --inputs /tmp/font-inputs --out /tmp/font-artifacts
```

Use `--revision` and a fresh input directory to select a different snapshot. Catalog Update uploads with `--skip-current`: a matching published family pointer skips source downloads and compilation. Omit that flag to verify individual objects during an upload. The [font package dry run](../.github/workflows/font-release.yml) compares completed artifacts with the package baseline but does not publish.

## Publish font packages

On a manual `sync`, `font-files` or `registry` run, choose `rc` or `stable` under `packages` to pack after every shard succeeds. Set `package_fonts` to comma-separated family IDs to limit the review. This never publishes to npm.

The registry supplies prepared packages for a pinned snapshot. The private
[publisher](../packages/publish/README.md) selects versions, packs the archives
and verifies them for publication. See its [review and adoption instructions](../packages/publish/README.md#review-and-adopt-packages)
for staging package text in font-files.

Artifact IDs combine the parsed family and subset records with a processor fingerprint. The fingerprint covers the build profile, Node version, lockfile, compiled core, family builder, and prepared manifest generation and serialization. Registry validation and upload orchestration are not build inputs. Keep output changes in the fingerprinted modules and add new output dependencies to `processorIdentity` in [the builder](./scripts/build-artifacts.ts).

Before promoting a package, compare an unpacked named static or variable face with the equivalent Google CSS2 response:

```sh
pnpm --dir registry compare-google-web /tmp/candidate/variable/roboto-serif --entry full.css --subset latin --baseline /tmp/unpacked-v5 > parity.json
```

The optional baseline is the corresponding unpacked promoted package. Removed root CSS imports, missing Google layout tags or tables, and different axes fail the comparison. The report records both file hashes, byte sizes and cmaps for review; raw cmap differences alone do not establish family-wide glyph loss. The Google response is live: retain the report with the release candidate. Sliced bundles, shaping, browser requests and original-source fidelity require separate checks.

See [`package.json`](./package.json) for the other registry commands, including `check:font-files`, `typecheck`, and `test`.
