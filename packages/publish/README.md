# Publish font packages

`@fontsource-utils/publish` is a private workspace. Pin the reviewed Fontsource
commit for the publisher, [packager](../packager/README.md) and [registry](../../registry/README.md)
together. The workspace version is not an npm release. New packages go to
`fonts/<provider>/<static|variable>/<id>`. Keep `providerLayout: true` in
`font-publish.json` and list the old roots so unconverted packages remain visible.

Run from the Fontsource root after `pnpm install --frozen-lockfile` and
`pnpm build:packages`.

```sh
pnpm fonts:publish --dry-run --font-files ../font-files --fonts recursive,abel
```

Omit `--fonts` for all eligible families.
The [manual workflow](../../.github/workflows/font-release.yml) only runs
this dry run. It checks the stable font-files index and stamped descriptors,
pins registry inputs, and packs changed scopes only. If the index contains a
placeholder such as `0.0.0-stage`, rerun `bun run published --pending` in a clean
v5 font-files checkout and review the verified versions before updating the index.
Text-only proposal review does not require an index.

The rehearsal does not trigger publication. If a pinned artifact is missing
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
archives are in `release/tarballs/{static,variable}`. Use a new `--out` for each run.

```sh
# Verify the archives offline. Optionally recover package text and inventories.
pnpm fonts:publish --dry-run --from release --offline --out reviewed
# Or try a local CLI build without contacting npm or the registry.
pnpm fonts:publish --dry-run --font-files ../font-files --packages dist --offline --out local
```

Local inputs cannot authorize publication. Local dry runs accept a missing
publication index but validate it if present.

## Automatic publication

[Catalog Update](../../registry/README.md#publish-font-packages) notifies
fontsource/font-files of the promoted revision. Its pinned prepare job checks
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

## Verify and record packages/

To review the generated text in font-files layout, run these commands from the
same tooling checkout. These operations are offline and use new directories:

```sh
node packages/publish/src/package-tree.ts --font-files ../font-files --from dist --out review
node packages/publish/src/package-tree.ts --font-files ../font-files --export --from review --out exported
```

Export verifies package text and inventories without fetching fonts. Omit
`--from` on export to select confirmed v6 scopes in a mixed checkout.
Only `package-tree.ts --release` stages replacements from a verified
publication, never from the proposed text. It checks the approved baseline,
sealed bytes, npm `latest` and exact API output. Follow the [font-files cutover
and rollback instructions](https://github.com/fontsource/font-files/blob/main/V6.md)
to adopt confirmed directories, inventories and both JSON indexes together.

Partial confirmation preserves failed scopes and their previous files. A
successful commit triggers another catalog refresh and the next batch.
If no scope can be confirmed, the job fails without pushing. Check the
receipt before retrying. Never merge the dry-run review branch.
