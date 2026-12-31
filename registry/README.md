# Registry

Fontsource’s registry records which source fonts, variants, and subsets each family distributes. This repository stores the metadata and licenses in [`data/`](./data/), not the font binaries.

Subset definitions and their numbered slices use the same CSS `unicodeRange` string as source capabilities, for example `"U+0041-005A, U+0061-007A"`. The API returns this format even for pinned revisions. Older offline snapshots with hexadecimal `ranges` pairs are converted in memory, without rewriting the snapshot.

## Reserved Font Names

Run `mise run audit-rfn /absolute/path/to/font-files` for a tab-separated
review list across providers. Add one or more `provider/id` keys to inspect
specific families, or `--source <id>` to check a community submission before
sync. Include `rfn` in sparse font-files checkouts. Permission checks need
full Git history.

Use `mise run audit-rfn /absolute/path/to/font-files --requests` to list
committed requests, including proposed families not yet in the catalog.
Each row has one status (`pending` or `approved`) and lists any other IDs
for that request in `aliases`. A blank sent date means the date is unknown.
The report also works in shallow clones and normalizes the original
inventories to these two statuses. Only approved agreements count as grants.

The [permissions guide](https://github.com/fontsource/font-files/tree/main/rfn)
explains how to record a grant in `rfn/RFN-####.toml`. The audit reads
committed agreements. It reports unlisted families and flags unclear or
changed license notices, holders and reserved names for review. It checks
notices and attribution, not embedded font tables.

For families without a grant, `matched-names` lists declared names found as
whole words or phrases in the family or display name (e.g. Russo in Russo One).
`name-mismatch` means no such overlap; don’t contact a holder just because a
parent’s notice was preserved. Check `review-name` for ambiguous declarations,
partial overlap or deprecated families, and `review-holder` for unclear or
conflicting credits. Even a `candidate` needs a manual check of the names
presented to users and who can grant permission for each one.

Registry sync includes the matching agreement ID in `provenance.rfn.agreement`.
For community submissions, it compares the license with the one in the commit
that first recorded approval, not the initial request. Ambiguous or changed
permissions need review and get no reference. The audit does not block publishing.

## Font validation

Run `mise run check-ots <directory>` on originals and generated webfonts.
Warnings are reported. OTS can exit successfully after dropping a broken
table, so the check also reads its diagnostics. We ship the original bytes,
not the repaired output.

The [baseline](../packages/registry/src/font-check.json) lists existing binaries
by SHA-256 and their exact OTS errors. It never exempts a failed scan or a
rejected font. Don’t add new submissions or updates to it. When upstream
fixes a font, remove the obsolete entries after checking for shared files.
A known security issue takes precedence: withdraw the exception and hold
the affected release for review.

## Reproduce a snapshot

Use the four repositories and exact commits in
[`data/upstreams.json`](./data/upstreams.json). The generator needs full Git
history to determine when each source changed.

Run from the repository root:

```sh
mise run generate-registry \
  <google-fonts-repo> <commit> <google-icons-repo> <commit> \
  <nam-files-repo> <commit> <font-files-repo> <commit>
pnpm --dir packages/registry run validate
```

To update registry data from upstream instead, run
`pnpm --dir packages/registry run sync /absolute/path/to/empty-directory`.
Use `sync-community` in place of `sync` for changed font-files sources only.
Both commands clone full history into the supplied directory and leave the
checkouts there for inspection. Neither commits nor publishes changes.

NAM supplies named repertoires and CJK slice strategies. For mixed text/emoji families whose emoji slices are missing from NAM, `data/google-web/` holds reviewed snapshots of the numbered faces from Google's modern CSS2 response. Refresh them deliberately with `mise run refresh-emoji <absolute-google-fonts-checkout> ../../registry/data`, then regenerate and review the package outputs. Weekly sync replays those files offline; each definition records its request URL and response SHA-256. Only ranges are imported, not Google font binaries. The standalone static `emoji` import uses the union of that family’s numbered ranges. Emoji-only distributions remain unsliced; a new family mixing CJK slicing and emoji requires review.

Sync generates `data/families/<provider>/<id>/distribution.json` from current source files, including weights, styles and axis bundles. Google’s current subset declarations and available definitions determine its named imports and slicing. A still-available default subset keeps its priority. Custom families may specify a character selection; otherwise they use the full font.

For community fonts, set `project.homepage` in the family’s `font-files` source metadata. For Google Fonts, sync uses the HTTPS `minisite_url` from `METADATA.pb` when the family has a project repository. It skips malformed URLs, embedded credentials and the repository itself. Sync doesn’t visit external sites. A reviewed `homepage` in [family overrides](./data/family-overrides.json) takes precedence and can also supply a website for Google Icons.

A full sync gives Google Fonts priority over community submissions with the same family ID. When Google withdraws a family, Fontsource keeps the last accepted record, including the pinned source revision, distribution and license. A valid community submission can take over that record. Community-only syncs never displace Google families. Google Icons are managed separately.

Provider changes do not by themselves deprecate a Google family. Existing deprecations are preserved on withdrawal; use [deprecations.json](./data/deprecations.json) to recommend successors. List active family IDs in preference order under `replacements`. The first also supplies the legacy `replacedBy` field.

Set `"retired": true` to stop upstream refreshes, new releases and discovery while preserving the family page, live preview and published packages. Retirement requires an existing live artifact but not a successor. Run registry generation to apply declarations to family status, then validate. From `packages/publish`, run `pnpm plan:deprecations /path/to/font-files` to review all-version npm warnings against the confirmed publication ledger. This does not change npm. Deploy API readers that accept the optional `deprecation` field before promoting the first snapshot that includes it.

Preserved Google sources use the same immutable source archive as other families. For named subsets, sync records `characters.includeExtra` so the remaining glyphs stay available even after a community submission takes over. Explicit `omitExtra` exclusions still win.

Coverage, features, variants and subsets can shrink as well as grow. Ambiguous source selections leave the previous family intact and retry on the next sync. The dedicated font-files check rejects ambiguous submissions. Invalid metadata, licensing and missing required definitions remain errors. See the [schema](../packages/formats/src/family.ts) and [validator](../packages/registry/src/families/validator.ts).

### Migrating retired fonts

A recommendation names the maintained family, not necessarily an identical font. Check the weights, styles and scripts your site uses before switching package imports and CSS family names. For example, Arima supports weights 100–700. If you need 800 or 900, keep the existing Arima Madurai package.

For Big Shoulders, choose the matching variable family (standard, Inline or Stencil) and set the optical size axis (`opsz`) to 10 for Text or 72 for Display. For Finlandica, start with Headline for the original design or Text for body copy. Check combining marks before switching. For Charis and Gentium, compare line breaks and line spacing with the previous edition.

### Family page donations

When reviewing new or changed projects, check the designer’s site, the project README and GitHub Sponsor links. Look for an explicit invitation to support the font or the foundry’s open-source work. Verify the recipient and HTTPS destination independently of the request. Skip membership-only pages, unrelated causes, stores and unconfirmed accounts.

Prefer the creator’s donation page or a direct link to the support section of the official project page or README. If there’s no usable support page, use a verified link the creator supplied, such as their GitHub Sponsors page. Don’t preselect a provider, amount, currency, tier or payment frequency.

For community fonts, add `project.donation` with the recipient’s `name` and HTTPS `url` beside `project.homepage` in `font-files`. For Google families, add a `donation` to the family’s [override](./data/family-overrides.json) with the same fields and the exact upstream `repository` URL. The catalog exposes only `name` and `url` under `project.donation`.

Review each family separately, even in a shared repository. Include first-party evidence in the change. When a project moves, remove the old link and verify the new source before restoring it. Sync never fetches or approves payment links.

## Catalog updates

[Catalog Update](../.github/workflows/catalog.yml) serializes changes on `main`.
Weekly runs sync every provider and reconcile storage. Relevant pushes check
the latest main against the live registry. A first-attempt push defers to a newer
pending push when GitHub confirms one is queued. Scheduled runs, manual runs
and retries never defer. A notification from font-files or
a no-input manual run checks for changed community sources, including removals
and moves, before doing the same reconciliation. A failed source check does
not advance the recorded source revision.

The workflow pins the tooling commit, live base, target revision and font-files
commit. To inspect an incremental plan without writing to storage, run
`pnpm --silent --dir packages/catalog run plan /absolute/path/to/font-files`
with the live registry commit available locally. Omit the checkout to use
font-files main. A packager-only change refreshes publication without rebuilding
registry data.

The following storage operations belong to CI. They share the JSON plan in
`CATALOG_PLAN` and check the pinned tooling commit. For a new snapshot, `archive` writes
immutable sources, views, previews and a complete family → artifact index before
the snapshot manifest. The manifest makes pinned reads possible, not live.
Only changed identities need builds. An identity covers the processor, family
and its referenced subset definitions. The first migration and weekly runs check
all families. Before the completion marker, the builder writes an immutable
`package-views/<sha256>.json` summary in the same bucket. Its digest is pinned
by the npm descriptor. Retain both the summary and prepared manifest across
catalog changes: exact package reads do not consult the live pointer.
A completed manifest permits reuse without downloading
fonts; this is not a byte audit of every stored asset.

Incremental shards compare each static and variable build plan with the
corresponding live manifest's `compilation` object metadata. This digest binds
source hashes, ordered selections, targets, features and the compiler. A match
reuses verified WOFF2 files and the face map, not the old CSS or family metadata.
A missing compilation key triggers compilation. If a matching artifact can't be
read after retries or fails verification, the shard fails without promotion. Only
complete sets of originals are saved as replayable input snapshots.

### One-time prepared storage migration

Use a trusted checkout with the registry S3 environment. The following commands
default to reads only. Omit the family to scan every family, including retired
and pinned versions. The output is one JSON record per family.

1. Run `mise run maintain-artifacts -- migrate` to inventory existing files,
   expected PUTs, missing hashes and potential net savings. Review the plans.
2. Only with authorization and writers paused, run
   `mise run maintain-artifacts -- migrate abel --apply <digest> --writers-paused`
   for each reviewed family. No manifest is rewritten. Re-plan after interruption:
   successfully copied blobs are reused. If an overlapping family has already
   populated a missing blob, review the smaller plan.
3. Before switching code, stop and drain all catalog and repair jobs, reconcile
   outstanding changes, then run `mise run maintain-artifacts -- verify` without a
   family. This hashes every required blob once per family. Missing, corrupt or
   unsupported manifests or blobs block cutover. Check the inventory against
   expected family counts. An acknowledgment flag does not lock storage.

Only after verification, deploy the shared-only API reader and check pinned
URLs before resuming publication with the matching writer. Every prepared file
is read from `blobs/sha256/<digest>`; existing manifests and URLs do not change.
Leave old copies in place for rollback. After new publication, an old reader
is no longer safe: use a compatible build for recovery.

### Removing redundant files

After confirming **all readers and writers** are on shared storage, explicitly
authorize one more full audit with `mise run maintain-artifacts -- verify --record-cutover --writers-paused`.
This replaces a single server-dated receipt without changing manifests.
Each recording invalidates old approvals. Never record before cutover. Before rollback, revoke the receipt
by removing `maintenance/prepared-blobs-v1` from the artifacts bucket while
writers are stopped. Repeat verification and recording after re-deploying.

`mise run maintain-artifacts -- prune abel` is read-only. Review every candidate,
check pinned URLs, and get separate approval to delete. After approval,
repeat with `--apply <prune-digest> --writers-paused`. Stop all writers first
and keep them stopped until cleanup finishes. Never overlap cleanup, receipt
renewal or rollback. R2 does not document conditional deletion.

Cleanup verifies both copies for the whole family, then rechecks the receipt
before each batch of up to 1,000 old files. A failed batch can still remove some
files. After a failure or interruption, review a fresh plan before retrying.
Cleanup never deletes manifests, shared blobs, cache keys or unrecognized
uploads. Retire the maintenance task and receipt once cleanup is complete.

### Catalog promotion

Deploy the indexed API reader before merging the archive writer. The first
new snapshot seeds immutable `views/sha256/<digest>` objects. Later snapshots
reuse unchanged nested views through 32 per-revision indexes. The five root
catalogs remain direct. Retain referenced objects and indexes for pinned reads.

The plan groups changed families into up to 16 shards. It balances source
bytes and estimated faces (targets × subsets and slices) separately. Promotion
reconstructs those groups from the pinned checkout and immutable index.
Each shard reports static and variable
packages compiled, reused or already complete. Upload totals count acknowledged
R2 writes and payload bytes for the reported attempts, not requests or network
traffic. They exclude objects reused without writing, conditional conflicts and
the live pointer.

The registry client retries transient requests within a 90-second download deadline.
Shards continue past isolated build failures, timeouts and immutable conflicts,
stopping after five failed families. Other shards run independently. Any unresolved
failure blocks promotion; completed manifests remain reusable.

Only staged builds can hand off completed shard identities, including reused builds.
`build-shard` reads the matrix entry from `SHARD`. `promote <shard-directory>` verifies those receipts against the immutable index. No shards
are needed for an unchanged index. One conditional write selects both the
registry revision and index digest in `current.json`. Never run these storage
commands for a local build. Retry failed shards while the base is still live;
a repeated promotion recognizes an already completed switch. If another
revision won, start a new run. Roll back discovery by restoring the previous
selection **including its object metadata**; retain pinned objects and the old
family pointers for pre-migration snapshots.

Source, exclusion and publication index changes in font-files wake the same
workflow. Notifications are not publication evidence. Only confirmed scopes in `metadata/published.json` enter
the API catalog and search. CI uses exact v6 outputs and their pinned prepared
artifacts, not the latest source family. Search can apply current discovery labels.
The primary package is static if available. Its pinned preview source supplies
the version (empty if unknown). Unicode ranges combine faces by subset across
both packages. The release ledger can still contain archived packages; staging
writes only manifest-backed versions to `versions.json` for promotion.

For a read-only search comparison, place `published.json` in a directory and
run `pnpm --silent --dir packages/catalog run search /path/to/directory > records.json`.

Catalog Update runs `stage-views` before promotion. It writes the immutable
catalog and pairing views to registry R2 and saves the validated records for
`publish-search`. After checking the live revision, it selects the versions,
catalog digest and pairing index digest together in the value and metadata of
`published_packages`. Refresh the catalog before deploying the v6-only reader. Keep prior objects for rollback. Algolia replacement and cache
invalidation are separate writes: rerun Catalog Update after a partial refresh or
after reverting confirmed evidence. Never roll back just the KV value.

For pairings, the catalog job needs `hb-shape` with FreeType and the public
specimens JSON passed to `stage-views`. Eligible published static families
become anchors. A common comparison pool combines reviewed recipes and
deterministic script samples. Each role is ranked by language coverage and
weight using the pinned package manifests and measured Latin advances.
Before selecting the index, staging validates each family's default API response
and reports how many have recommendations in their default role. A valid empty
list is allowed when no companion covers the sample.
The staging queue overlaps font reads and HarfBuzz work across eight families.
CI reuses Latin measurements by verified file digest for the same probe source
and native toolchain. It still verifies the package pins and font bytes on every
run. A cache miss recomputes measurements; no cached ranking can suppress
changes to the companion pool, recipes or language samples.
The index references one immutable ranking table per family. Unmeasured
variable weights share an order. Change directional recommendations in
`packages/catalog/src/pairings/featured.ts` or exceptions in `ranking.ts`.
No user-provided text is used for preparation.

The refresh commits readable snapshots to `font-files/metadata/api/` only
when they change. `fonts.json` includes each family’s package versions and Unicode ranges,
`variable.json` contains the variable index, and `axis-registry.json` includes
the v1 compatibility values. No download counts, ranking or run timestamps are
stored. Compare any two commits with `git diff <before> <after> -- metadata/api`.
These files are outputs only: they do not trigger a sync. Confirmation still
owns `metadata/published.json` and `FONTLIST.json`. A newer publication
supersedes the projection. Snapshot commits can replay over unrelated changes
but never overwrite concurrent snapshot edits. New sources wait for their own
community sync; they block publication, not discovery.

## Web package behavior

For subsetted Google families, aggregate stylesheets include an `extra` face when the source maps characters outside the named subsets and web slices used by that stylesheet. Its `unicode-range` covers only those remaining characters, so text covered by the existing faces does not fetch the extra file. This preserves codepoint coverage, not shaping across separate fonts. Curated custom selections stay limited to the requested characters.

When Latin is the default, browsers can use it to stack an acute accent on `ê` or `å` instead of selecting the font's own `ế` or `ǻ` from another subset. For standard, unsliced families with remaining coverage, the build also includes those stacked letters, their canonical intermediates and their combining marks in Latin. A single distributed source must contain the stacked letter, the accented base and the combining mark. Other Vietnamese marks, such as the breve and horn, are included in Vietnamese so decomposed text need not fetch `extra` just for a mark.

For automatic text distributions, supported scripts select candidate definitions. The same mapping supplies the offline CLI. Full sync reports newly available definitions and scripts without automatic selection for review; a new definition alone does not create an import. Latin wins overlaps in automatic distributions when present.

Standard, unsliced distributions with a Latin default and remaining coverage use the same rules across providers. Latin takes unassigned directional isolates (U+2066–2069) and narrow no-break spaces (U+202F) so a control cannot hide a word in Chrome or force a second download for a formatted number. Latin Extended also includes the available combining marks for its letters so decomposed text such as `c\u030C` can select the same face as `č`. These additions avoid emptying an existing `extra` face. Custom definitions, explicit coverage limits and numbered slices are not expanded.

The archive, shards and publication checks use the same pinned family and unmodified subset definitions. Only compilation needs character coverage. It reads each verified font's character map once per source, so another weight cannot add marks to it. The compiler fingerprint covers the coverage rules. Cache hits and publication checks need neither the fonts nor separate source capability requests.

For an oversized package, set `"omitExtra": ["static"]` in its `distribution.json` (or select `"variable"` or both). This is a reviewed coverage reduction, never an automatic size fallback. The selected web build, including its preview and npm package, loses the remaining characters. Named subsets, numbered slices and desktop originals are unchanged. Compare the packed archives and character coverage before changing a publication exclusion.

The Chiron Sung HK static trial reduced the npm archive from 196,661,989 to 110,835,734 bytes but removed 27,953 codepoints per face. Its 1,904 named and numbered WOFF2 files were byte-identical. The variable package retains the full repertoire (46,276,029 bytes packed). Keep static publication excluded until registry acceptance is established.

Named imports follow current declarations. Single Day, Song Myung, Stylish and Sunflower now serve Latin characters through their aggregate stylesheets rather than separate `latin.css` imports.

For Google Fonts, sync resolves omitted axes from the family’s `registry_default_overrides`, then the Google axis registry, then the source font. Only differences from the source go into `axisDefaults` in `distribution.json`. For example, Playfair uses `{ "opsz": 14, "wdth": 100 }` for static and weight-only files. Target weight, style and retained ranges take precedence. Source inspection always reports the original defaults.

Web packages use the pinned subsetter’s shaping defaults and retain lining, oldstyle, proportional and tabular numerals when the source provides them. Generated CSS does not turn these features on. Readout retains its four gauge styles and Tally Marks keeps both tally styles. Other discretionary alternates are not guaranteed in a web subset; original font files retain the full upstream feature set.

Use the CSS entrypoints for color fonts. Browsers select the COLRv1 file or one alternative. When the author's outlines cover the painted glyphs, we offer those outlines without requiring color support. For static instances at the source's default coordinates, we also keep the original SVG artwork and palette when coverage is complete. Shared SVG documents stay intact, but only retained glyphs reference them. Variable faces use outlines because SVG paths cannot interpolate.

Whole source previews keep their SVG artwork when it covers the painted glyphs. Standalone static SVG fonts keep their original glyph order when a single selection covers the whole font. Color artwork never changes the requested subsets or imports. Whole static COLRv1 fonts without usable outlines can offer a separate SVG source when its coverage is complete. If neither alternative is safe, the build reports the affected subsets and keeps the original distribution.

When normal subsetting removes all COLR artwork, the builder retries with the source's stylistic sets and keeps them only if they restore artwork. This retains alternate designs without enabling them by default. These decisions use the font tables, not family names or source-specific repairs.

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
To rebuild a live family from pinned sources, use
`pnpm --dir packages/registry run build-artifacts --force --revision <live-sha> -- <id>`
with the matching processor and authorized storage access. This skips completion
markers and binary reuse. The normal conditional uploads fill missing files,
accept matching files and reject conflicts. No live pointers move.

## Verify font rendering

Use [the private font verifier](../packages/verifier/README.md) to check real package imports, browser downloads and rendering against original fonts.

## Publish font packages

After a successful refresh with synchronized sources, Catalog Update sends the
promoted revision and pinned font-files commit to
[Font Release](https://github.com/fontsource/font-files/blob/main/.github/workflows/font-release.yml).
**Once enabled, this includes weekly and manual runs.** The publisher prepares
changed packages itself and records only confirmed replacements. That commit
triggers the next refresh. An unchanged catalog produces no publication commit.

Use [Font Package Dry Run](../.github/workflows/font-release.yml) to update
unconfirmed packages under `fonts/` on font-files main without publishing. Catalog Update can publish. Disable Font Release before rollback or any
reconciliation that must not publish. See the [publisher](../packages/publish/README.md).

## Compare package output/

Before promoting a package, compare an unpacked named static or variable face with the equivalent Google CSS2 response:

```sh
pnpm --silent --dir packages/registry run compare-google-web /tmp/candidate/variable/roboto-serif --entry full.css --subset latin --baseline /tmp/unpacked-v5 > parity.json
```

The optional baseline is the corresponding unpacked promoted package. Removed root CSS imports, missing Google layout tags or tables, and different axes fail the comparison. The report records both file hashes, byte sizes and cmaps for review; raw cmap differences alone do not establish family-wide glyph loss. The Google response is live: retain the report with the release candidate. Sliced bundles, shaping, browser requests and original-source fidelity require separate checks.

See [registry scripts](../packages/registry/package.json). Check submissions with `pnpm --dir packages/registry run check-font-files /path/to/font-files`. Only pass `--write` when updating the snapshot. Script paths are relative to the registry workspace.
