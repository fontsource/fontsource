# Registry

Fontsource’s registry records which source fonts, variants, and subsets each family distributes. This repository stores the metadata and licenses in [`data/`](./data/), not the font binaries.

Subset definitions and their numbered slices use the same CSS `unicodeRange` string as source capabilities, for example `"U+0041-005A, U+0061-007A"`. The API returns this format even for pinned revisions. Older offline snapshots with hexadecimal `ranges` pairs are converted in memory, without rewriting the snapshot.

## Reproduce a snapshot

Use the four repositories and exact commits in
[`data/upstreams.json`](./data/upstreams.json). The generator needs full Git
history to determine when each source changed.

Run from the repository root:

```sh
pnpm --filter '@fontsource-utils/core' build
pnpm --dir packages/registry run generate \
  <google-fonts-repo> <commit> <google-icons-repo> <commit> \
  <nam-files-repo> <commit> <font-files-repo> <commit>
pnpm --dir packages/registry run validate
```

NAM supplies named repertoires and CJK slice strategies. For mixed text/emoji families whose emoji slices are missing from NAM, `data/google-web/` holds reviewed snapshots of the numbered faces from Google's modern CSS2 response. Refresh them deliberately with `pnpm --dir packages/registry run refresh-emoji <google-fonts-checkout> ../../registry/data`, then regenerate and review the package outputs. Weekly sync replays those files offline; each definition records its request URL and response SHA-256. Only ranges are imported, not Google font binaries. The standalone static `emoji` import uses the union of that family’s numbered ranges. Emoji-only distributions remain unsliced; a new family mixing CJK slicing and emoji requires review.

Sync generates `data/families/<provider>/<id>/distribution.json` from current source files, including weights, styles and axis bundles. Google’s current subset declarations and available definitions determine its named imports and slicing. A still-available default subset keeps its priority. Custom families may specify a character selection; otherwise they use the full font.

Coverage, features, variants and subsets can shrink as well as grow. Ambiguous source selections leave the previous family intact and retry on the next sync. The dedicated font-files check rejects ambiguous submissions. Invalid metadata, licensing and missing required definitions remain errors. See the [schema](../packages/registry/src/families/schema.ts) and [validator](../packages/registry/src/families/validator.ts).

## Catalog updates

[Catalog Update](../.github/workflows/catalog.yml) serializes changes on `main`.
[Catalog Push](../.github/workflows/catalog-push.yml) keeps one pending push
while a refresh runs. Each admitted push reads the latest `main`, including
changes from replaced pushes. Scheduled and explicit operations, including
font-files submissions and package reviews, keep their own queue entries.
It replaces the separate sync, archive and web artifact workflows. Deploy the
[compatible API reader](../api/README.md#prepared-previews) first. Retire old
pointer writers and enable this workflow before enabling font-files notifications.

| Operation | Effect |
| --- | --- |
| `sync` | Weekly refresh of all providers and full storage reconciliation. |
| `font-files` | Compare the recorded and current source trees, including deletions and both sides of moves. Validate before advancing the source revision. |
| `registry` | Check the current main branch against the live registry. Relevant pushes request this operation. |
| `repair` | Restore missing files for explicit, space-separated live family IDs in `fonts`. Never move pointers, refresh readers or prepare packages. |
| `search` | Refresh API metadata and search from the live snapshot and a pinned font-files checkout, without rebuilding fonts. |

The workflow pins the tooling commit, live base, target revision and font-files
commit. For a new snapshot, `archive --stage --base <live-revision>` writes
immutable sources, views, previews and a complete family → artifact index before
the snapshot manifest. The manifest makes pinned reads possible, not live.
Only changed identities need builds. An identity covers the processor, family
and its referenced subset definitions. The first migration and `--full` check
all eligible families. UnifontEX has no live artifact to repair. Before the completion marker, the builder writes an immutable
`package-views/<sha256>.json` summary in the same bucket. Its digest is pinned
by the npm descriptor. Retain both the summary and prepared manifest across
catalog changes: exact package reads do not consult the live pointer.
A completed manifest permits reuse without downloading
fonts; this is not a byte audit of every stored asset.

Incremental shards compare each static and variable build plan with the
corresponding live manifest's `compilation` object metadata. This digest binds
source hashes, ordered selections, targets, features and the compiler. A match
reuses verified WOFF2 files and the face map, not the old CSS or family metadata.
A missing key triggers compilation. A checksum mismatch stops promotion. Only
complete sets of originals are saved as replayable input snapshots.

Deploy the indexed API reader before merging the archive writer. The first
new snapshot seeds immutable `views/sha256/<digest>` objects. Later snapshots
reuse unchanged nested views through 32 per-revision indexes. The five root
catalogs remain direct. Retain referenced objects and indexes for pinned reads.

The Actions summary counts families selected for work and static and variable
packages compiled, reused or already complete. Upload totals count acknowledged
R2 writes and payload bytes for the reported attempts, not requests or network
traffic. They exclude objects reused without writing, conditional conflicts and
the live pointer.

The registry client retries transient requests within a 90-second download deadline.
Shards continue past isolated build failures, timeouts and immutable conflicts,
stopping after five failed families. Other shards run independently. Any unresolved
failure blocks promotion; completed manifests remain reusable.

Only staged builds can hand off completed shard identities, including reused builds.
`archive --promote <shard-directory> --base <live-revision>` (with the same
`--full` setting) verifies those receipts against the immutable index. No shards
are needed for an unchanged index. One conditional write selects both the
registry revision and index digest in `current.json`. Never run these storage
commands for a local build. Retry failed shards while the base is still live;
a repeated promotion recognizes an already completed switch. If another
revision won, start a new run. Roll back discovery by restoring the previous
selection **including its object metadata**; retain pinned objects and the old
family pointers for pre-migration snapshots.

Font-files dispatches `font-files` for source changes and `search` for index
changes. These are wakeups, not
publication evidence. Only confirmed scopes in `metadata/published.json` enter
the API catalog and search. CI uses exact v6 outputs and their pinned prepared
artifacts, not the latest source family. Search can apply current discovery labels.
The primary package is static if available. Historical provider versions and v5
variant ranges stay frozen; for new families the version describes the pinned
preview source (empty if unknown) and ranges combine faces by subset.

Keep the API METADATA key `catalog` frozen. To recover it, extract the exact
bytes with `git show a28051ce770906e5d1db643df31be8782c883c78:metadata/fontsource.json > legacy.json`
in font-files, check the SHA-256 against catalog.yml and restore those bytes.
For a read-only search comparison, place that file beside `published.json` and
run `pnpm --silent --dir packages/registry run search /path/to/directory > records.json`.

Catalog Update stages the immutable catalog in registry R2 before promotion.
After checking the live revision, it selects the versions and catalog digest
together in the value and metadata of `published_packages`. Older Workers
can read just the versions. Only the original v5 selection can bootstrap without
a digest. Verify the new reader and a successful refresh before advancing v6
versions. Keep prior objects for rollback. Algolia replacement and cache
invalidation are separate writes: rerun `search` after a partial refresh or
after reverting confirmed evidence. Never roll back just the KV value.

The last step commits readable snapshots to `font-files/metadata/api/` only
when they change. `fonts.json` includes the v5 ranges used by detail requests,
`variable.json` contains the variable index, and `axis-registry.json` includes
the v1 compatibility values. No download counts, ranking or run timestamps are
stored. Compare any two commits with `git diff <before> <after> -- metadata/api`.
These files are outputs only: they do not trigger a sync. Confirmation still
owns `metadata/published.json` and `FONTLIST.json`. If the push loses a race,
run a new update against current main rather than forcing the snapshot.

## Web package behavior

For subsetted Google families, aggregate stylesheets include an `extra` face when the source maps characters outside the named subsets and web slices used by that stylesheet. Its `unicode-range` covers only those remaining characters, so text covered by the existing faces does not fetch the extra file. This preserves codepoint coverage, not shaping across separate fonts. Curated custom selections stay limited to the requested characters.

For an oversized package, set `"omitExtra": ["static"]` in its `distribution.json` (or select `"variable"` or both). This is a reviewed coverage reduction, never an automatic size fallback. The selected web build, including its preview and npm package, loses the remaining characters. Named subsets, numbered slices and desktop originals are unchanged. Compare the packed archives and character coverage before changing a publication exclusion.

The Chiron Sung HK static trial reduced the npm archive from 196,661,989 to 110,835,734 bytes but removed 27,953 codepoints per face. Its 1,904 named and numbered WOFF2 files were byte-identical. The variable package retains the full repertoire (46,276,029 bytes packed). Keep static publication excluded until registry acceptance is established.

Named imports follow current declarations. Single Day, Song Myung, Stylish and Sunflower now serve Latin characters through their aggregate stylesheets rather than separate `latin.css` imports.

Web packages use the pinned subsetter’s shaping defaults and retain lining, oldstyle, proportional and tabular numerals when the source provides them. Generated CSS does not turn these features on. Other discretionary alternates are not guaranteed in a web subset; original font files retain the full upstream feature set.

Akshar’s `ctrs.css` and `full.css` retain both `CTRS` and `wght`; the root and `wght.css` remain weight-only. For optical-size-only families such as Ballet, Jaro and Hedvig Letters Serif, use `opsz.css` instead of `standard.css`.

## Build locally

Build a family from the registry without uploading it:

```sh
pnpm --dir packages/registry run build-artifacts abel --inputs /tmp/font-inputs --out /tmp/font-artifacts
```

Use `--revision` with a fresh input directory to select another snapshot.
Local builds verify frozen inputs and regenerate outputs, ignoring previous
output files. They do not write discovery pointers.

Catalog shards upload directly using the registry's `REGISTRY_R2_*` credentials.
Repair checks the live artifact identity and rebuilds from the pinned originals
even if the manifest exists. If the live identity no longer matches and an old file is missing, run
`sync` to build the new artifact without reusing the incomplete one.
Conflicting stored bytes are never overwritten.

## Publish font packages

To prepare packages in the same Catalog Update run, manually choose `sync`,
`font-files` or `registry` and set `packages` to `rc` or `stable`. Use
`package_fonts` for a comma-separated selection such as `abel,inter`; leave it
empty for all eligible families. The catalog update itself is **live**. Only the
package step is a dry run, and scheduled or push runs never request it.

After a successful refresh, the read-only job uses the same tooling and font-files
commits and requires the promoted registry revision. It keeps the catalog queue
until packing finishes. A packing failure does not undo promotion or search.
Use [Font Package Dry Run](../.github/workflows/font-release.yml) for a separate
review of the current inputs without changing the catalog.

The [publisher](../packages/publish/README.md) verifies the archives but does not
publish them during either workflow. Publishing approved archives runs from
font-files for npm provenance. Only confirmed versions feed the next search refresh.

## Compare package output

Before promoting a package, compare an unpacked named static or variable face with the equivalent Google CSS2 response:

```sh
pnpm --silent --dir packages/registry run compare-google-web /tmp/candidate/variable/roboto-serif --entry full.css --subset latin --baseline /tmp/unpacked-v5 > parity.json
```

The optional baseline is the corresponding unpacked promoted package. Removed root CSS imports, missing Google layout tags or tables, and different axes fail the comparison. The report records both file hashes, byte sizes and cmaps for review; raw cmap differences alone do not establish family-wide glyph loss. The Google response is live: retain the report with the release candidate. Sliced bundles, shaping, browser requests and original-source fidelity require separate checks.

See [registry scripts](../packages/registry/package.json). Check submissions with `pnpm --dir packages/registry run check-font-files /path/to/font-files`. Only pass `--write` when updating the snapshot. Script paths are relative to the registry workspace.
