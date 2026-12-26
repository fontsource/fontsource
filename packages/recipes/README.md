# Font release recipes

Private tooling for maintainers of [font-files](https://github.com/fontsource/font-files).
This workspace is not published or bundled with the CLI.

`stageRelease` reads a TOML recipe and optional lock from `recipes/`. It
uses the filenames declared by each accepted `sources/<id>/metadata.json`,
not every edition in the upstream ZIP. An initial lock requires the same
commit, original bytes and license notice. Replay verifies the tag, asset and
checksums. No scripts from the release are run.

The caller supplies the same family check it runs for contributions. The
returned temporary directory contains sources and a proposed lock only after
every family passes. The caller owns review and cleanup; the accepted files
are never overwritten.

Run `pnpm --dir packages/recipes test` from a workspace with dependencies installed.
