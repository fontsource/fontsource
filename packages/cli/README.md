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
Use `--all` for the entire catalog. This pins catalog
membership, not a single build of every family. Static and variable packages
for each family come from the same artifact.

Every build writes a **new directory** (`dist` by default, or `--out <directory>`).
The packages are in `static/<id>` and `variable/<id>`, with checksums alongside
them in `inventory/<kind>/<id>.json`. A failed build discards its staging tree.
To make a tarball, use npm directly: `npm pack ./dist/static/inter`.

`build --from <directory>` rebuilds an existing tree from its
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

For a complete submission check, install `ots-sanitize` and run
`fontsource verify ./sources/example --build`. This checks the originals,
builds a temporary preview, checks the generated webfonts and verifies the
packages. Pass `--build preview` to keep the checked packages in a new directory.
Only exact matches for the CLI’s reviewed font bytes and OTS errors are allowed.

## Release recipes

From a [font-files](https://github.com/fontsource/font-files) checkout with
`ots-sanitize` on your path, use the recipe name without its extension:

```sh
fontsource recipes lock 0xproto
fontsource recipes check 0xproto
fontsource recipes update 0xproto
fontsource recipes update --all --out review
```

- `lock` compares the accepted originals and notice with GitHub Latest or
  replays the pinned release. It prints the path to a temporary directory
  with the generated lock. New supplementary credits need interactive review.
- `check` verifies the pin and checks for updates without keeping files.
  Omit the name to check every recipe.
- `update` requires an existing lock. It writes `report.md` and any verified
  changes under `updates/` in a new directory (temporary unless you pass
  `--out`). A failed family makes the command exit nonzero, but verified
  siblings are still available for review. Discard incomplete runs without
  `report.md`.

These commands never replace accepted files. Remove temporary directories
after review. Checks read current family ownership from Fontsource on GitHub.
For large scans, set `FONTSOURCE_GITHUB_TOKEN` to a read-only token.
`update --all --discover` uses it to skip ZIPs with unchanged release metadata;
omit `--discover` for a full replay. See the [recipe reference](../recipes/README.md)
for selectors, notices and review requirements.

## V6 package contract

- Use the physical CSS entrypoints to choose variants. The build inventory
  holds the scope summary, ordered face manifest and checksums for replay.
  It sits outside the installable package and is not needed to serve fonts.
- Use `package.json` for version, exports and license ID, and `LICENSE` for
  license text. No generated changelog, WOFF fallback or local Sass mixins.
- Use `@include mixins.faces($metadata)` to customize font rules or
  `mixins.generator` to write your own. Otherwise, import the CSS directly.
  Each stylesheet has an explicit export with and without `.css`; all use
  the same side-effect-only TypeScript declaration.

## Working from the repository

Run `pnpm --filter '@fontsource-utils/cli...' build` from the workspace root,
then use `node packages/cli/dist/cli.mjs` in place of `fontsource`. The legacy verifier
in font-files is only for checking existing v5 packages.

For pinned registry artifact builds, use the [registry tooling](../../registry/README.md#build-locally).
For custom character selections or feature settings, use [Core](../core/README.md#building-from-sources).
The [private publisher](../publish/README.md) verifies review trees and sealed
archives offline. A local CLI build cannot authorize publication.
