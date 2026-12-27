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

## Provider changes

After adoption, checks and updates use the registry in the tooling checkout.
The [provider lifecycle rules](../providers/src/lifecycle.ts) decide which
families can update; the recipe only manages their release pins.
Google-owned families, held Google migrations and deprecated community
families are paused. A new submission need not be in the registry yet.
A fully paused recipe keeps its lock and makes no upstream requests.

For a shared recipe, only active families appear in the proposed sources
and top-level `originals`. The lock keeps paused families' previous release
details and checksums in `retained`. When a family returns to active community
ownership, the next check verifies its old pin and proposes catching up even
if the latest tag hasn't changed. No recipe edits are needed.

## Discovery

`discoverUnchanged` queries up to 25 repositories per GraphQL request. It
returns keys whose release metadata matches the lock, not an integrity
verdict. Pass all other keys to `checkRelease` and periodically audit all
active recipes without discovery.
Tokens only go to GitHub API requests, never ZIP or notice downloads.

Run `pnpm --dir packages/recipes test` from a workspace with dependencies installed.
