# Publish font packages

`@fontsource-utils/publish` is a private workspace. Each run checks out Fontsource
main once to select the publisher, [packager](../packager/README.md) and
[registry](../../registry/README.md). The publish job uses that same commit. The workspace version is not an npm release. New packages go to
`fonts/<provider>/<static|variable>/<id>`. List legacy roots and exclusions in
`font-publish.json` until migration is complete.

Run `pnpm fonts:publish --dry-run` from the Fontsource root with a current
`../font-files` checkout after `pnpm install --frozen-lockfile` and
`pnpm build:packages`. Start with no `release/` directory. This checks the
confirmed index and packs changes across the entire eligible catalog.
The [hosted rehearsal](../../.github/workflows/font-release.yml) also produces
a review bundle. Neither path publishes. If a pinned artifact is missing
after a processor change, finish the matching artifact build rather than using
an older preview.

For a dry run with changes, download `package-review.bundle` and run these commands
in a font-files clone. The commit shows package replacements and inventories from
the verified tarballs, not a second build. It is for review only: do not merge it.
The published index and font list stay unchanged until confirmation.

```sh
git fetch origin main
git fetch ./package-review.bundle package-review
git diff FETCH_HEAD^ FETCH_HEAD -- fonts/google/abel/package.json fonts/google/static/abel/package.json
```

Keep `release/views/` with the tarballs. Each schema 2 release stores the summary
and manifest there for offline verification. The packed descriptor binds both to
the prepared artifact. Schema 1 archives remain readable for offline audits
only. Regenerate candidates after deploying the registry and API readers.

Review `release/manifest.json` for exclusions, unchanged packages, versions
and destinations. The exact npm
archives are in `release/tarballs/{static,variable}`.

To audit a downloaded release offline, run `node packages/publish/src/tarball.ts release`.
Use the [CLI](../cli/README.md) for custom local builds.

## Automatic publication

[Catalog Update](../../registry/README.md#publish-font-packages) notifies
fontsource/font-files of the promoted revision. Its prepare job checks
the live snapshot, skips confirmed hashes and exclusions, and seals a batch.
It stops after the first group of 24 families that brings the batch to at
least 240 changed packages. Standalone dry runs have no batch limit.

The publish job takes the artifact ID and both digests from its own prepare job.
The selection binds inputs, contents and versions. The release digest also
binds each archive's SHA-512. Neither digest taken from an arbitrary download
establishes provenance. Historical channel-bearing manifests are audit-only.

Each upload immediately moves npm `latest`. The publisher checks exact bytes
before and after upload, including after a lost acknowledgement. It never
replaces an occupied version or retags it. The receipt includes verified names
and failures. A subsequent run reconciles unconfirmed uploads against npm.

## Recording confirmed packages

The publisher checks the baseline, receipt, sealed archives, npm `latest` and
exact API output before replacing package files and updating both indexes.
The [font-files verifier](https://github.com/fontsource/font-files/blob/main/scripts/verify.ts)
checks committed text and inventories in place without downloading fonts.

Partial confirmation preserves failed scopes and their previous files. A
successful commit triggers another catalog refresh and the next batch.
If no scope can be confirmed, the job fails without pushing. Check the
receipt before retrying. Never merge the dry-run review branch.
