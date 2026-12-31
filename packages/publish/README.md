# Publish font packages

`@fontsource-utils/publish` is a private workspace. Each run pins one Fontsource
commit for the publisher, [packager](../packager/README.md) and
[registry](../../registry/README.md). The workspace version is not an npm release. New packages go to
`fonts/<provider>/<static|variable>/<id>`. List legacy roots and exclusions in
`font-publish.json` until migration is complete.

Run `pnpm fonts:publish --dry-run` from the Fontsource root with a current
`../font-files` checkout after `pnpm install --frozen-lockfile` and
`pnpm build:packages`. Start with no `release/` directory. This checks the
confirmed index and packs changes across the entire eligible catalog.
Local dry runs write package text and inventories to `release/generated/`.
The [hosted dry run](../../.github/workflows/font-release.yml) refreshes unconfirmed
packages in `fonts/<provider>/<kind>/<id>` and `metadata/artifacts/<kind>/<id>.json`.
A flat v5 package stays in place until its replacement is confirmed. Updates to
already confirmed v6 packages are available only in the uploaded archives.
Neither run publishes to npm or changes confirmed packages, `metadata/published.json` or `FONTLIST.json`.

Run the hosted dry run between releases. Both jobs push without force. If
`main` advances, rerun the dry run or, for an interrupted publication, follow
the recovery steps below.

Keep `release/views/` with the tarballs. Each schema 2 release stores the summary
and manifest there for offline verification. The packed descriptor binds both to
the prepared artifact. Schema 1 archives remain readable for offline audits
only. Regenerate candidates after deploying the registry and API readers.

Review `release/manifest.json` for exclusions, unchanged packages, versions
and destinations. The exact npm
archives are in `release/tarballs/{static,variable}`.

To audit a downloaded release offline, run `node packages/publish/src/tarball.ts release`.
Use the [CLI](../cli/README.md) for custom local builds.

## Retiring packages

Mark the family as retired in the [registry](../../registry/README.md). Preview
the desired warnings with `pnpm plan:deprecations /path/to/font-files` from
this workspace. This local command reads the publication ledger, not npm.

Font Release checks all versions of each confirmed, non-excluded package
against npm before building any fonts. It seals and confirms pending warnings
in a separate first phase so a new catalog during a long build cannot discard
them. If nothing needs a warning, this phase skips publication and confirmation.
Unpublished successors defer the warning until a later release.
Unrelated existing warnings require manual review. The npm job rechecks before
applying `npm deprecate` to all versions, including prereleases. Confirmation
checks npm again; warning-only runs do not change the ledger or commit files.
Retry with a fresh catalog run if npm has not yet propagated the change.
Removing a retirement never clears an npm warning automatically.

Deploy the phase-aware publisher before the two-phase font-files workflow.
Older workflows and local dry runs still prepare a combined release. The npm
credential must allow deprecation for both scopes.

## Automatic publication

[Catalog Update](../../registry/README.md#publish-font-packages) notifies
fontsource/font-files of the promoted revision. An isolated tooling job bundles
the release commands and their private dependencies with tsdown from Fontsource
main without reading the font inputs. Before preparation and again before npm,
the runner skips superseded revisions, sources, confirmed versions and publication
policy. It compares both the catalog pin and the dispatch checkout to avoid
missing changes while a job was queued.

When introducing the pinned dispatch, pause Font Release and let existing jobs
finish. Update both workflows and the tooling together, then re-enable Font
Release and request a fresh Catalog Update. Do not replay unpinned dispatches.

Both phases use the same tooling commit and independently check freshness.
The package phase skips retired families, confirmed hashes and exclusions.
It packs 24 families at a time to bound temporary storage.

To check whether a package changed, preparation hashes the new output using
the published artifact ID from `metadata/artifacts/`. A rebuild alone does not
require a new version. Changed packages always pin the new artifact.

The publish job downloads the commands by artifact ID from the tooling job and
takes the package artifact ID and both digests from its own prepare job.
Neither publication nor confirmation installs dependencies. Only publication
has npm credentials; only confirmation can push to GitHub.
The selection binds inputs, contents and versions. The release digest also
binds each archive's SHA-512. Neither digest taken from an arbitrary download
establishes provenance. Historical channel-bearing manifests are audit-only.

Up to eight uploads run concurrently. If the npm CLI reports E429, all workers
pause new uploads for a minute. Each upload immediately moves npm `latest`.

The publisher checks existing versions against the sealed tarballs.
For new uploads it records the npm CLI result without polling the registry.

## Recording confirmed packages

A fresh confirmation job checks the baseline, receipt, sealed archives, npm `latest` and
exact API output before replacing package files and updating both indexes.
If `latest` is missing or behind, confirmation can schedule another read
every 30 seconds during the first three minutes of package checks. Registry
requests keep their normal timeouts. Confirmation never retries an upload.
The [font-files verifier](https://github.com/fontsource/font-files/blob/main/scripts/verify.ts)
checks committed text and inventories in place without downloading fonts.

Partial confirmation preserves failed scopes and their previous files. A
successful commit triggers a catalog refresh. Unchanged packages are skipped.
If no scope can be confirmed, the job fails without pushing. Check the
receipt before retrying.
