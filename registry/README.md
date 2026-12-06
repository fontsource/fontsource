# Registry

This private workspace package maintains Fontsource's text-only font registry
and prepares web assets. It is repository tooling, not a public package.

## Commands

Run from the repository root:

~~~sh
pnpm --filter '@fontsource-utils/registry' generate <google-repo> <google-commit> <google-icons-repo> <google-icons-commit> <nam-repo> <nam-commit> <font-files-repo> <font-files-commit>
pnpm --filter '@fontsource-utils/registry' validate
pnpm --filter '@fontsource-utils/registry' check:font-files <font-files-repo>
pnpm --filter '@fontsource-utils/registry' archive
~~~

All source revisions must be exact 40-character commits. Generation also
requires complete Git history so per-path provenance is accurate; shallow
repositories are rejected.
New Google families receive an initial distribution from their declared subsets
and inspected source variants. Every sync reconciles named distributions against
current declarations and NAM definitions, even when the family did not change.
Existing mappings, defaults, slicing, variants, and whole-font distributions are
preserved. Sync warns about missing definitions, slicing conflicts, and retained
undeclared mappings. Record deliberate omissions with a reason in
`SUBSET_EXCLUSIONS` in `scripts/google.ts`. Registry data is refreshed weekly or
on demand by the
[registry sync workflow](../.github/workflows/registry-sync.yml), which
validates changes before committing them to `main`.
If a Google update drops a source needed by a distributed weight, style, or axis
bundle, sync keeps the previous family revision (including its license and
subsets) only if it still resolves the entire distribution. The job summary
identifies the target and both revisions. Other families continue updating;
this family is retried on each sync. Retiring a public target requires an
explicit distribution change. Ambiguous source selections remain errors.
Families present in the previous registry but absent from their provider are
retained with their original sources and marked `deprecated`. A reappearing
family is generated as active again unless it has a reviewed replacement.
Google owns a family when its ID also exists in `fontsource/font-files`.
Sync migrates the existing distribution to Google after checking that every
published variant resolves against Google's sources, then removes the old
Fontsource record. Later syncs do not recreate it, even if Google removes the
family and its retained Google record becomes deprecated.
Successors are never guessed: `data/replacements.json` contains only reviewed
mappings.
Google’s explicit language lists override cmap detection. References without a
language record are logged and omitted; other families are matched against the
registry language requirements using the cmap shared by every source face.
Reviewed corrections in `data/family-overrides.json` are applied after provider
generation when character coverage alone would produce misleading language
claims or a specialist font has no useful specimen text.

The [registry archive workflow](../.github/workflows/registry-archive.yml)
runs after registry data changes. It copies the exact registry files and every
verified source font into the private `fontsource-registry` R2 bucket:

~~~text
registry/sha256/<sha256>
sources/sha256/<sha256>
sources/sha256/<source-sha256>/preview-1.woff2
snapshots/<fontsource-commit>/api/...
snapshots/<fontsource-commit>/manifest.json
current.json
~~~

Each snapshot includes family, language, subset, axis, symbol, and source
capability views projected into the public API contract in
[`api/shared/registry.ts`](../api/shared/registry.ts).
Family detail views always include the complete license and reviewed
distribution with an explicit `all` or `subsets` character mode. Icon families
also declare their supported input modes and link to the lazy symbol catalog;
every source links to its capability view.
Each family detail also identifies the representative source used for capability
inspection. Families whose best preview subset differs from their package
default expose that reviewed subset explicitly.
The committed registry format remains private and can change without changing
those responses. The manifest maps every registry file, API view, and source to
a SHA-256 object and is written before `current.json` selects the complete
snapshot.

Google font and icon sources can be recovered from their pinned GitHub commit.
Registry-managed sources must already exist at their content-addressed R2 key.

Archiving also creates full-source WOFF2 previews for sources referenced by a
distribution. Compression preserves the source's complete character coverage,
features, and axes; it does not use package subsetting. Previews are read from
the verified R2 originals, so the same archive command backfills existing
sources, including registry-managed ones. Existing previews are reused without
reconversion. The encoding version keeps their URLs immutable.

Family source views advertise `previewUrl` only for these derivatives; original
`downloadUrl` values are unchanged. All previews must be stored before a new
snapshot becomes current. Deploy API support before the archive and website
when possible. CSS retains the original as a second source while deployments
overlap, and older snapshots without `previewUrl` continue using originals.
The next archive run publishes the backfill; interrupted runs reuse previews
already uploaded and leave the current snapshot unchanged.

The workflow needs `REGISTRY_R2_ENDPOINT` and bucket-scoped Object Read & Write
credentials in `REGISTRY_R2_ACCESS_KEY_ID` and
`REGISTRY_R2_SECRET_ACCESS_KEY`.

## Web assets

Build locally without uploading:

~~~sh
pnpm --filter '@fontsource-utils/registry' artifacts abel recursive --inputs /tmp/font-inputs --out /tmp/font-artifacts
~~~

Omit family IDs to build the catalog. The runner pins one API snapshot, verifies
the archived originals, and processes one family at a time through Core. Frozen
inputs can be replayed offline. `--revision` selects an archived registry snapshot;
use a new input directory when changing snapshots.

The manual [web assets workflow](../.github/workflows/web-artifacts.yml) defaults
to a local build. Enter space-separated family IDs to test a smaller set.
Select upload to write WOFF2, CSS and manifests to the `fontsource-artifacts`
bucket using `R2_S3_ENDPOINT`, `R2_ACCESS_KEY_ID`, and `R2_SECRET_ACCESS_KEY`.

Each build lives at `prepared/<id>/<kind>/<artifact>/`; its identity covers
the inputs and processor. A fresh runner always builds locally, so it needs time
and disk for every selected family. Reruns can reuse verified local outputs.
Uploading skips identical R2 objects and rejects mismatches. One family pointer
advances after all kinds are complete. Older builds remain accessible by ID.

`GET /v1/registry/families/:id/artifacts/:kind` exposes completed builds without
requiring npm publication. Its file URLs serve the same assets to the CDN and CLI.
The CLI can pin the returned identity with `?artifact=...`; it assembles packages
without rebuilding fonts. Generated binaries stay outside this repository.

## Structure

- `scripts/generate.ts` coordinates one complete registry build and validation.
- `scripts/build-artifacts.ts` prepares and stores standard web assets.
- `scripts/build/` shares verified input loading and registry-to-Core build planning
  with the CLI's local processing path.
- `scripts/font-files.ts` implements Git-backed Fontsource ingestion.
- `scripts/google-icons.ts` ingests Material Icons, Material Symbols, and their
  public name-to-codepoint mappings.
- `scripts/google.ts` owns `data/families/google/` and writes family metadata,
  discovery metadata, source inspection, documents, licenses, languages, and
  normalized axis metadata.
- `scripts/nam.ts` writes Unicode subset and slicing definitions.
- `scripts/git.ts` reads immutable Git trees and path history.
- `scripts/inspection.ts` maps Core's provider-neutral font inspection into
  registry records.
- `scripts/schema.ts` defines the Zod contracts; `scripts/validator.ts` checks
  files and cross-file references.
- `data/upstreams.json` records the exact source repository revisions.
- `data/families/<provider>/<id>/family.json` combines family metadata, source
  declarations, and inspected source properties, including glyph coverage,
  layout features, outlines, and color tables. IDs are globally unique across
  providers and are derived from directory names.
- Every family includes `license.txt` and `distribution.json`. Distribution
  records the exact static variants, variable axis bundles, and character
  distribution Fontsource publishes. Character distribution is either the
  full repertoire or named subset mappings with an optional family-wide
  slicing strategy.
- Icon families also include `icons.json` with public names, Unicode
  codepoints, and supported input modes.
- `data/languages.json` defines semantic languages, public names, and the
  private codepoint requirements used for automatic matching.
- `data/replacements.json` records reviewed successor relationships between
  globally unique family IDs.
- `data/family-tags.json` assigns reviewed cross-provider discovery tags.
- `data/family-overrides.json` contains reviewed language, specimen, and preview
  subset corrections that provider syncs must preserve.
- `data/taxonomy.json` defines the reviewed classification and tag labels.
- `data/subsets/` and `data/axes.json` contain shared Unicode and axis data.

## Invariants

- Ingestion inputs are local repositories pinned to exact commits.
- Committed registry output is canonical, deterministic, text-only, and schema-validated.
- Public API views explicitly map registry records rather than exposing them.
- Provenance comes from Git history, not prior generated metadata.
- Each provider owns its directory; one adapter never changes another
  provider's records. The registry coordinator owns migrations to Google.
- Removed provider families remain buildable but are marked `deprecated`.
- Replaced families retain their own sources; `replacedBy` recommends an active
  successor and never aliases its binaries.
- `github` provenance can recover a missing source from an exact commit;
  `registry` provenance requires the source to be promoted to R2 first.
- Distribution is registry state, not derived from legacy catalogs. Provider
  metadata supplies named subset additions but never removes a public import.
- Taxonomy describes discovery and context. It does not select input behavior;
  symbol interaction comes only from a catalog's explicit input modes.
- If a Google Fonts family omits its license file, sync preserves the reviewed
  license text already committed for that family and fails when none exists.
- Published variants are explicit relations, not weight/style cross-products.
- Named subset definitions and a slicing strategy are separate outputs. A
  family-wide slicing strategy replaces named subsets in aggregate CSS.
- Build format, package version, storage paths, and artifact hashes are global
  release concerns and do not belong in family distribution records.
- Core owns generic font processing; these scripts own provider ingestion, NAM
  data, and web-build orchestration.

## Font-files sources

The `fontsource/font-files` adapter accepts reviewed source families:

~~~text
sources/<id>/
  metadata.json
  license.txt
  files/*.ttf
  files/*.otf
  description.en-US.md
  article.en-US.md
~~~

The two Markdown files are optional. `metadata.json` contains the portable
family fields and declares every source file:

~~~json
{
	"id": "example",
	"family": "Example",
	"classifications": ["display", "sans-serif"],
	"license": {
		"id": "OFL-1.1",
		"url": "https://openfontlicense.org/open-font-license-official-text/"
	},
	"sourceFiles": [
		{
			"path": "files/Example-Regular.ttf",
			"variant": { "weight": 400, "style": "normal" }
		}
	]
}
~~~

The adapter derives hashes, sizes, inspection, modification dates, Git
provenance, and languages supported by every source face. Optional `tags` are
reviewed discovery metadata. An optional `languages` list overrides automatic
matching, including an empty list for fonts with no semantic language support.
The source repository stores the raw binaries; this repository commits only
generated text records.

## Package releases

Prepare a release locally without publishing or modifying the package baseline:

~~~sh
pnpm --filter '@fontsource-utils/registry' plan-release \
  --font-files /path/to/font-files --out /tmp/font-release --fonts abel,recursive
~~~

The API must already expose completed web artifacts. The runner downloads those
assets, compares package hashes with `font-files`, checks occupied npm versions,
and writes a release plan. Omit `--fonts` to select the registry catalog.

The manual **Font Package Plan** workflow reads the `font-files` baseline and
uploads only its `release-plan.json` report to GitHub Actions. There is no publish
mode, npm write token, CDN promotion, or `font-files` write access.

## Development

~~~sh
pnpm --filter '@fontsource-utils/registry' typecheck
pnpm --filter '@fontsource-utils/registry' test
pnpm check
~~~
