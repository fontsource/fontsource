# Font release recipes

Private tooling for maintainers of [font-files](https://github.com/fontsource/font-files).
This workspace is not published or bundled with the CLI.

`stageRelease` reads a TOML recipe and optional lock from `recipes/`. It
uses the filenames declared by each accepted `sources/<id>/metadata.json`,
not every edition in the upstream ZIP. An initial lock requires the same
commit, original bytes and license notice. Replay verifies the tag, asset and
checksums. No scripts from the release are run.

Pass `{ update: true }` to check for a newer release after adoption. The
previous lock must still match both the accepted upstream release and the
local originals. An unchanged release or retag of the same commit and ZIP
produces no review directory. Updates retain curated metadata and notices
and list changed originals by family.

The caller supplies the same family check it runs for contributions. The
returned temporary directory contains sources and a proposed lock only after
every family passes. The caller owns review and cleanup; the accepted files
are never overwritten.

Run `pnpm --dir packages/recipes test` from a workspace with dependencies installed.
