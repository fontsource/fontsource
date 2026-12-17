# Fontsource CLI

Build self-hostable font packages, inspect a font or check a local submission.
No Fontsource checkout, publishing credentials or storage access required.

```sh
fontsource build inter recursive
fontsource verify dist
fontsource build --from dist --offline --out rebuilt
```

## Build packages

Pass family IDs to download verified CSS and WOFF2 files from the registry.
Use `--all` for the eligible catalog (excluding UnifontEX). This pins catalog
membership, not a single build of every family. Static and variable packages
for each family come from the same artifact.

Every build writes a **new directory** (`dist` by default, or `--out <directory>`).
The packages are in `static/<id>` and `variable/<id>`, with checksums alongside
them in `inventory/<kind>/<id>.json`. A failed build discards its staging tree.
To make a tarball, use npm directly: `npm pack ./dist/static/inter`.

`build --from <directory>` rebuilds an existing tree from its manifests and
inventories instead of selecting current registry versions. It preserves pinned
CSS, regenerates package text and checks local fonts. Missing fonts can come
from the verified cache (`$XDG_CACHE_HOME/fontsource/objects`, default
`~/.cache/fontsource/objects`) or the pinned artifact. Add `--offline` to forbid
downloads.

`verify [directory]` checks a complete tree against its inventories, including
CSS and font bytes. It never downloads or repairs files. This checks local
consistency, not provenance or publication history. Omit the directory to
check the current working directory.

## Local source submissions

```sh
fontsource inspect ./Example-Regular.ttf
fontsource verify ./sources/example
fontsource build ./sources/example --out preview
fontsource verify preview
```

Use an explicit path like `./example` for a source directory. A bare name like
`example` always selects a registry family. Local builds work offline and
compile the original fonts with full character coverage and the submission’s
static and variable variants. They use the latest input modification date,
not an upstream commit date, and do not apply registry overrides.

`inspect` shows a short summary in a terminal. Use `--json` or pipe the output
for the full report, including Unicode coverage and OpenType features.
Embedded names are not proof of licensing.

`verify` checks an uncommitted `sources/<id>` directory: metadata, `license.txt`,
all TTF/OTF originals under `files/`, sample text coverage and whether the static and variable
variants resolve unambiguously. Declared static variants override embedded
values as in registry ingestion. License checks flag empty documents and
recognizable OFL or Apache truncation, not legal compliance.

Inspection and verification run offline and write nothing. Failures exit
nonzero. The catalog-wide registry check still runs in CI.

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
then use `node packages/cli/dist/cli.mjs` in place of `fontsource`. The older CLI pinned
in font-files is for verifying existing v5 packages, not new submissions.

For pinned registry artifact builds, use the [registry tooling](../../registry/README.md#build-locally).
For custom character selections or feature settings, use [Core](../core/README.md#building-from-sources).
The [private publisher](../publish/README.md) verifies review trees and sealed
archives offline. A local CLI build cannot authorize publication.
