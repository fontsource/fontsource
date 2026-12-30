---
name: verify-fonts
description: Verify Fontsource font compilation, distribution, subsetting, CSS imports, glyph shaping, color artwork, downloads and browser rendering. Use before writing custom font probes, including when independently verifying a bundler change.
---

From the target checkout, use the smallest check that would catch the regression:

- Offline compilation and Vite imports: `mise run check-fonts`.
- Focused browser comparison: `mise run verify-fonts -- --family noto-color-emoji --json`. Use `--group color` for a group, `--help` for the list.
- Diff: `mise run verify-fonts -- --changed --json`. Override origin/main with `--base REF`. Use `--list` to preview. Omit selectors for a full run.

Add `--offline` when network is unavailable or disallowed, `--compare /path/to/base-run` for a baseline. Don't install tools or run alongside another core build. Exit 0 = clean or skipped, 1 = findings (including existing), 2 = unavailable. A skip isn't verification; a changed hash alone isn't a failure.

For visual claims inspect the linked HTML: package, original, fallback from top to bottom. Check `results.json` for requests and widths. Report new vs existing findings and gaps. Prefer extending [specimens](../../../packages/verifier/src/specimens.ts) over ad hoc scripts; verification alone never authorizes edits.

[Setup and limits](../../../packages/verifier/README.md)
