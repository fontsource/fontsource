# Font verifier

Check what a consumer imports and what the browser actually displays. This private workspace builds a regular face with the real registry planner, bundles the generated package with Vite, and renders it in Chromium, Firefox and WebKit. It needs neither the website nor a running server.

## From the repository root

```sh
mise run check-fonts                         # offline, no browsers
pnpm --dir packages/verifier exec playwright install chromium firefox webkit
mise run verify-fonts -- --changed --list    # preview the affected families
mise run verify-fonts -- --changed --json
mise run verify-fonts -- --group color
mise run verify-fonts -- --family geist --offline
mise run verify-fonts                        # all specimens
```

Use `--help` to list groups and families. `--changed` includes committed, staged, unstaged and untracked paths since the merge base with `origin/main` (override with `--base REF`). A change to a specimen’s registry files selects that family. Shared processor and dependency changes run the full matrix. The selection is deliberately conservative; a skip means no matched scenarios, not a pass.

The first run downloads missing GitHub originals at registry-pinned revisions. The packager shares verified bytes across worktrees under `$XDG_CACHE_HOME/fontsource/objects` (default `~/.cache/fontsource/objects`). `--offline` refuses a cache miss. Every run regenerates metadata, subsets, fonts and CSS and checks the hashes again. Run one task per checkout because the core build is shared.

## Read the evidence

Each run writes a directory under `node_modules/.cache/fontsource-verify/`. Open the printed `index.html`. Each browser image shows the package, the original and the system fallback, top to bottom. `results.json` records sanitizer findings, requests and widths. `files.json` contains hashes of the emitted CSS and WOFF2 files.

To compare revisions, save the base run's directory and pass its absolute path to the candidate:

```sh
mise run verify-fonts -- --group marks --compare /path/to/base-run --json
```

Use the same platform, browser versions, verifier and specimens. The baseline must cover all selected families and engines. Findings are classified as added, existing or resolved. File changes are informational. Exit 0 means clean or explicitly skipped; 1 means findings, including existing ones; 2 means verification was unavailable or incomplete.

All emitted WOFF2s are checked against the artifact and OpenType Sanitizer. Only the [selected strings](src/specimens.ts) are visually checked. Pixel comparisons use the same browser's original, not committed screenshots. Inspect differences before concluding a regression. WebKit is not branded Safari.

The standard package job covers fast offline tests. [Browser CI](../../.github/workflows/verify-fonts.yml) is advisory on pull requests and runs the full matrix weekly or manually. Download the report artifact for details. Browser results and integrity decisions are never cached.
