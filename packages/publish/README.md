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

Dry runs prepare stable versions by default. Use `--channel rc` to prepare a
prerelease (`6.0.0-rc.N`). Omit `--fonts` for all eligible families.
The [manual workflow](../../.github/workflows/font-release.yml) only runs
this dry run. It checks the stable font-files index and stamped descriptors,
pins registry inputs, and packs changed scopes only. If the index contains a
placeholder such as `0.0.0-stage`, rerun `bun run published --pending` in a clean
v5 font-files checkout and review the verified versions before updating the index.
Text-only proposal review does not require an index.

[Catalog Update](../../registry/README.md#publish-font-packages) can also call this
dry run after refreshing discovery. It passes `--expect-revision <sha>` to reject
a different live snapshot before packing. This is a check, not an override. If a
pinned artifact is missing after a processor change, finish the matching artifact
build rather than using an older preview. Review the `font-release-attempt-N`
artifact for the successful run attempt.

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

## Publish approved archives

Obtain the selection SHA-256 independently from the trusted registry dry run. Approve
the manifest SHA-256 after reviewing the archives. The first binds the inputs,
content and versions; the second also binds every archive's SHA-512. Neither
hash alone establishes provenance. Never take approvals from an untrusted upload.

```sh
pnpm fonts:publish --from release --channel stable --allow-stable \
  --approve-selection "$selection_sha256" --approve-release "$release_sha256"
```

Run authorized publication in **fontsource/font-files** CI with a reviewed
Fontsource tooling checkout. The CI repository must match the npm package
repository for provenance. This requires OIDC and npm access to both scopes.
Each stable upload immediately moves npm `latest` for that package, even if a
later upload fails. Approve that effect before dispatch. For a prerelease, use
a separately reviewed RC build with `--channel rc` and omit `--allow-stable`.
RCs only move `rc`. Neither operation commits, pushes or updates the catalog.

For interrupted or partial uploads, repeat the same approved invocation with the
same directory. It checks npm before sending anything for each version and again
after an upload, even on error. Matching bytes are skipped, different bytes are
never replaced, and one failed scope does not block its sibling. Only a completed
attempt writes `publication.json`, including verified names and any failures.

## Review and adopt packages

To review the generated text in font-files layout, run these commands from the
same tooling checkout. These operations are offline and use new directories:

```sh
node packages/publish/src/package-tree.ts --font-files ../font-files --from dist --out review
node packages/publish/src/package-tree.ts --font-files ../font-files --export --from review --out exported
```

Export verifies package text and inventories without fetching fonts. Omit
`--from` on export to select confirmed v6 scopes in a mixed checkout.
Only `package-tree.ts --release` stages replacements from a verified stable
publication, never from the proposed text. It checks the approved baseline,
sealed bytes, npm `latest` and exact API output. Follow the [font-files cutover
and rollback instructions](https://github.com/fontsource/font-files/blob/main/V6.md)
to adopt confirmed directories, inventories and both JSON indexes together.

If confirmation is partial, retry the same release against the same frozen
checkout into a fresh directory before adopting anything. Adopting a subset
ends that approval: deferred scopes need fresh review against the changed baseline.
