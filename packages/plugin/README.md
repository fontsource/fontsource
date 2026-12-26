# @fontsource/plugin

Private workspace prototype for Vite 8 and standalone PostCSS. Build it from the
repository root with `pnpm --filter '@fontsource/plugin...' build`. Run its local
fixture tests with `pnpm --dir packages/plugin test`. It isn't published.

Choose **one** adapter. For a framework using Vite, add the Vite plugin to the
framework's Vite plugins rather than installing a separate integration.

```ts
// vite.config.ts
import fontsource from '@fontsource/plugin/vite';
import { defineConfig } from 'vite';

export default defineConfig({ plugins: [fontsource()] });
```

Or run the PostCSS plugin **after** imports and utilities have been expanded:

```js
// postcss.config.mjs
import fontsource from '@fontsource/plugin/postcss';

export default { plugins: [fontsource()] };
```

PostCSS processes one document at a time. Pass an output CSS path (`to`) or
configure `outputDir`. Assets default to a `fonts/` directory next to the CSS.
Set `publicPath` if the served URL differs from the relative file path.

Write ordinary CSS. No font imports or separate Fontsource configuration file
are required.

```css
:root { --brand: "Inter", sans-serif; }
body { font-family: var(--brand); }
.price { font-variant-numeric: slashed-zero; }
```

The plugin looks for known primary families in `font-family` and `font`,
including referenced custom properties. It skips families with an existing
`@font-face`. It doesn't scan markup, runtime styles, or fallback names.
Vite collects stylesheets across the client build. In development it can only
see stylesheets that have been requested.

For names that only appear in a CMS, inline styles, or JavaScript, opt in to
the known families at build time:

```ts
fontsource({ include: ['Abel', 'Open Sans'] })
```

This emits these families even without CSS references. `include` merges with
per-family overrides and is equivalent to setting `include: true` on each
family. A `false` override takes precedence. It does not inspect runtime
text, rewrite inline styles, or download arbitrary font names at runtime.
An author-provided `@font-face` still wins.

The first build normally downloads pinned originals from the Fontsource
registry, checks their SHA-256 hashes, and compiles WOFF2 files locally.
If the plugin catalog contains a verified precompiled match for the exact
selection, it fetches those WOFF2s instead. The browser
uses self-hosted assets. Keep the emitted license files alongside the fonts.
The cache defaults to `node_modules/.cache/fontsource`; use `offline: true`
to disallow downloads after priming the cache. Use `cacheDir` to relocate it
for CI. Concurrent variants reuse the same original. Temporary network errors
are retried; an integrity failure stops the build.

By default, all styles and static weights are emitted, or a variable font
when available. Unicode ranges let browsers request only the faces they need.
Large families can take time to compile. Detected layout features are retained
across the stylesheet, not enabled globally. By default, only the local
fallback gets metric adjustments. Its Unicode coverage is limited to the
generated text faces so it won't capture unrelated characters later in the
stack. Icon, symbol, math-only and emoji-only families don't get text fallbacks.

Both adapters accept optional overrides. Only restrict the repertoire or
ranges when you know what **all** the text using that family will need:

```ts
fontsource({
  fonts: {
    Inter: {
      styles: ['normal'],
      weights: [400, 700],
      subsets: ['latin'],
      features: ['ss01'],
      preload: true, // Vite HTML only
    },
    Roboto: false, // Managed elsewhere
  },
})
```

Use `weights: [400, 700]` for either kind of font. Static fonts emit just
400 and 700. Variable fonts keep the continuous 400–700 range. One weight
pins the axis. Use `axes` for other dimensions, e.g. `axes: { opsz: [14, 24] }`.
Explicit `axes.wght` still works but can't be combined with `weights`.

Use `characters` instead of `subsets` for a fixed string, and `features: 'all'`
to request all available layout features.
Use top-level `fallback: false` to leave stacks untouched, or `display` to
change the default `swap`.

Preload is off by default. In Vite HTML builds, `preload: true` selects at
most one unsliced normal face for that family on each page that uses it
through static imports. Lazy imports and unused theme variables don't request
preloads. Combining `include: true` and `preload: true` opts in on every page.
For SSR, let the renderer choose preload links; the plugin doesn't know the
route or user preference.

### Editor hints and diagnostics

In TypeScript, use the catalog spelling of a family name to get completions
for its subsets, feature tags, styles and axes, with bounds in axis hovers.
No editor extension is needed. Runtime lookup is case-insensitive.

A likely typo in CSS such as `font-family: Intre, sans-serif` produces a
suggestion, not a download or a rewrite. Use `fonts: { Intre: false }` if the
name is intentional. Invalid configured families and selections fail before
downloading, even when the family isn't used in CSS.

Add `report: true` to see weights, adjusted fallbacks and emitted WOFF2
sizes. Vite prints the report at build time, not on every dev refresh.
Standalone PostCSS writes it to stderr per document so CSS on stdout stays
clean. Totals count unique font files, not licenses, CSS or page downloads.

### Consistent vertical metrics

If a font has different line heights across platforms, opt in for that family:

```ts
fontsource({ fonts: { Inter: { metrics: 'normalize' } } })
```

Fontsource reads the horizontal header (`hhea`) of the selected normal variable
or regular 400 face, or the first selected face if neither is available. It
sets `ascent-override`, `descent-override` and `line-gap-override` on every
generated face for that family. The adjusted fallback uses the same reference
unless disabled. Normalization does not rewrite font files or author-provided
faces. Browsers without descriptor support use the font's original metrics.
Check existing layouts after opting in, especially tight line heights.

See [architecture and regression cases](./ARCHITECTURE.md) for integration
boundaries and remaining limitations.
