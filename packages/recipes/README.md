# Font release recipes

The [Fontsource CLI](../cli/README.md#release-recipes) bundles this workspace.
See the [font-files maintainer guide](https://github.com/fontsource/font-files/blob/main/CONTRIBUTING.md#track-an-existing-github-release)
for setup and adoption.

## Selection and replay

One TOML per GitHub repository. Each `[fonts.<id>]` lists `license` and
`files`. Name the OFL by its repository path. When the release uses
another filename, set both, for example
`license = { repository = "licenses/LICENSE", release = "OFL.txt" }`.

Prefer scoped globs such as `ttf/Example-*.ttf` for new styles. Bare names
match anywhere under the notice. Paths are relative to its directory.
Only selectors containing `*` or `?` use glob matching, so brackets in
variable font names are literal in exact filenames.

## Sources

Every recipe follows GitHub Latest. Choose one source for the repository:

| Setting | Files |
| --- | --- |
| `asset = "Example-*.zip"` | One matching release ZIP (default `*.zip`). Override per family for separate ZIPs. |
| `source = "assets"` | Individual TTF or OTF release assets. |
| `source = "repository"` | Prebuilt fonts at the release commit. |

For individual assets the repository OFL is sufficient unless you explicitly
name a release copy or accompanying credit file. If upstream relocates a
notice, review and re-adopt the family rather than bypassing its pinned checks.

There is no fallback between sources. We never run upstream build scripts.
Each family pins its tag, revision, publication time and original SHA-256
checksums. ZIPs also pin the asset name and digest. The lock records
selectors when the filenames alone can't reproduce the selection.

For repository sources we require a complete Git tree without links or
submodules. We fetch matching fonts and notices, check parent directories
up to the root and verify Git blob IDs. Each family can select up to 128
files and 128 MiB, including notices. Accepted and proposed selectors
share this budget for same-tag changes.

Initial adoption requires the accepted revision, originals and notice.
If the accepted repository commit is newer than Latest, we verify ancestry
and require identical selected filenames, bytes and notices in both trees.
The lock records the submission as `acceptedRevision` alongside the
release's `revision`. We replay both until a release includes the accepted
commit. We never backdate the submitted files.

## Attribution review

The accepted OFL, repository notice and any bundled copies must match
apart from CRLF, trailing whitespace and final blank lines. Only recognized
SIL FAQ texts in `OFL-FAQ.txt` count as supplementary documentation.
For a previously accepted ZIP, the digest binds existing credit files.
Changed or missing credits stop the update.

If the accepted `license.txt` includes additional attribution before or
after the complete OFL, compare it with upstream first. In that family’s
section use `credits = "AUTHORS.txt"` for a file beside the OFL that
matches the entire supplement, or `credits = "local"` for local additions.
Initial adoption requires interactive confirmation. The lock pins both
the normalized upstream notice and the exact accepted bytes. Review any
change manually. Updates never rewrite the accepted notice.

## Staging

`stageRelease` stages a temporary directory for review. With `update: true`
it verifies the accepted files first, then reconciles the selection, even
on an unchanged tag. Retained filenames keep their variant overrides; new
files use normal provider inspection. Each staged family contains the complete
replacement set. The caller supplies the contribution check and owns cleanup.

## Scheduled checks

`checkRelease` requires a lock. It cleans up after invoking the optional
update callback with the staged families and directory, old and proposed
locks, and upstream inventory changes. Only the staged families should be
copied before the callback returns; the proposed lock also contains unchanged siblings.
Supplying a failure callback allows verified siblings to advance independently.
A `ScanError` always stops the batch.

Discovery and replay share one revision of Fontsource main per scan. We read
provider directories, held migrations and the status of selected families at
that revision. Missing or truncated policy data stops the scan.

[Provider lifecycle rules](../providers/src/lifecycle.ts) pause Google-owned
families, held migrations and deprecated community families. When siblings
advance, paused pins are marked retained until the family explicitly returns
to active community ownership. Fully paused recipes make no upstream requests.

`discoverUnchanged` groups up to 25 repositories per GraphQL request. Matching
metadata is not an integrity check. Replay other keys and periodically audit
all active recipes. Tokens only go to GitHub API requests.

Run `pnpm --dir packages/recipes test` from an installed workspace.
