# Font release recipes

Private tooling for maintainers of [font-files](https://github.com/fontsource/font-files).
This workspace is not published or bundled with the CLI.

`stageRelease` reads a TOML recipe and optional lock from `recipes/`. It
uses the filenames declared by each accepted `sources/<id>/metadata.json`,
not every edition in the upstream ZIP. An initial lock requires the same
commit, original bytes and license notice. Replay verifies the tag, asset and
checksums. No scripts from the release are run.

The ZIP, tagged repository and accepted OFL notices must agree. Comparison
ignores CRLF versus LF, trailing spaces and tabs on each line, and final
blank lines. This never rewrites the accepted notice or changes
which bytes are hashed for the ZIP and originals.

Pass `{ update: true }` to check for a newer release after adoption. The
previous lock must still match both the accepted upstream release and the
local originals. An unchanged release or retag of the same commit and ZIP
produces no review directory. Updates retain curated metadata and notices
and list changed originals by family.

The caller supplies the same family check it runs for contributions. The
returned temporary directory contains sources and a proposed lock only after
every family passes. The caller owns review and cleanup; the accepted files
are never overwritten.

`checkRelease` requires a lock. It rebuilds the accepted release and checks
the latest release, returning a newer tag only if it can be staged. It
removes both candidates. Its optional fifth argument runs once for a verified
update, before cleanup, with the temporary directory, accepted lock and
proposed lock. Copy files needed for review before returning. Batch callers
should stop on `ScanError` if GitHub rejects the token or limits requests.

`discoverUnchanged` queries up to 25 repositories per GraphQL request. It
returns keys whose release metadata matches the lock, not an integrity
verdict. Fully replay all other keys and periodically audit every lock.
Tokens only go to GitHub API requests, never ZIP or notice downloads.

Run `pnpm --dir packages/recipes test` from a workspace with dependencies installed.
