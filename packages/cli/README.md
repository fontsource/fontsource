# Fontsource CLI

Build self-hostable packages from Fontsource’s public registry. The CLI does
not publish packages or need storage credentials.

```sh
fontsource build inter recursive --out dist
fontsource build --all --without-fonts --out review
fontsource inspect ./Example-Regular.ttf
fontsource verify sources/example
```

- `build` downloads the prepared CSS and WOFF2 files, checks their sizes and
  SHA-256 hashes and preserves the exact bytes. The default output is `dist`.
  Verified downloads are reused from `$XDG_CACHE_HOME/fontsource/objects`
  (default `~/.cache/fontsource/objects`) and checked again before use.
- `build --without-fonts` fetches only manifests and generates package text,
  including CSS, with the installed renderer. The default output is `review`. Use this to
  review changes without downloading fonts, not to install or publish a package.

Both build modes take one or more family IDs or `--all` for the eligible catalog
(excluding UnifontEX). `--all` pins catalog membership, not the build of every
family. Each family’s static and variable packages must come from the same
artifact. The CLI checks license text, font inventories and ordered CSS URLs
before committing the result to a **new directory**. Failure discards the
staging tree.

The npm package directories are `static/<id>` and `variable/<id>`. Their
checksums live alongside them in `inventory/<kind>/<id>.json`.

## Reproduce packages locally

Start with a tree created by `fontsource build`, including its sibling
`inventory/` directory. No Fontsource checkout or npm credentials are needed.

```sh
fontsource packages verify dist
fontsource packages reproduce dist --offline --out reproduced
fontsource packages pack reproduced --out tarballs
```

- `verify` checks generated text, CSS and font bytes against the local package
  data and inventories. It never repairs files. This checks consistency, not
  the provenance of the inputs.
- `reproduce` writes a new tree (default `reproduced`). It preserves pinned CSS,
  regenerates other package text and checks local fonts. Missing fonts can
  come from the verified cache or the pinned artifact, never a newer build.
  Use `--offline` to forbid downloads. Text-only builds use the installed CSS
  renderer and must be materialized before verification or packing.
- `pack` verifies a complete tree, then runs npm offline with lifecycle scripts
  disabled. Archives go under `static/` and `variable/` in a new directory
  (default `tarballs`). These are local builds, not official release archives.

## Local source submissions

`inspect` reads one font and reports its names, version, weight, style, axes,
glyph count, Unicode coverage and OpenType features. Use it before writing
`metadata.json`; embedded names are not proof of licensing.

`verify` checks an uncommitted `sources/<id>` directory: metadata, `license.txt`,
all TTF/OTF originals under `files/`, sample text coverage and whether the static and variable
variants resolve unambiguously. Declared static variants override embedded
values as in registry ingestion. License checks flag empty documents and
recognizable OFL or Apache truncation, not legal compliance.

Both commands run offline and write nothing. Successful results are printed as
indented JSON; failures exit nonzero. The catalog-wide registry check still
runs in CI. `verify` does not check generated packages or publication history.

## V6 package contract

- `metadata.json` schema 1 summarizes **this scope**: id, family, provider,
  category, variable flag, weights (including continuous CSS ranges), styles,
  subsets and default subset. `attribution` preserves the source credit when
  supplied, omitting placeholders. Registry editorial data, full source records
  and sibling configurations stay out of npm.
- `manifest.json` schema 1 describes actual faces, axes, Unicode ranges,
  filenames, source modification date and ordered entrypoint indexes. Read
  the faces selected by the desired stylesheet, not a v5 `unicode.json` map.
- Use `package.json` for version, exports and license ID, and `LICENSE` for
  license text. No generated changelog, WOFF fallback or local Sass mixins.
- The matching workspace Sass utility supports
  `@include mixins.entrypoint($metadata, 'index.css')`. The old v5
  generator mixins reject the v6 map. Use ordinary CSS/JS imports if you do
  not need Sass customization. Each actual stylesheet has an explicit export
  with and without `.css`; all use the same side-effect-only TypeScript declaration.

## Working from the repository

Run `pnpm --filter '@fontsource-utils/cli...' build` from the workspace root,
then use `node packages/cli/dist/cli.mjs` in place of `fontsource`. Do not
replace the legacy CLI pinned by the v5 publication workflow.

For original-source builds, use the [registry tooling](../../registry/README.md#build-locally).
For custom character selections or feature settings, use [Core](../core/README.md#building-from-sources).
The [private publisher](../publish/README.md) verifies review trees and sealed
archives offline. A local CLI build cannot authorize publication.
