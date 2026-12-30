# @fontsource-utils/core

A low-level utility library for processing font files for the Fontsource ecosystem.

## Installation

```bash
pnpm add @fontsource-utils/core
```

## Features

- **Web-optimized font generation**: Convert TTF/OTF fonts to WOFF2 and WOFF formats
- **Font subsetting**: Generate subsets based on Unicode ranges or character sets
- **CSS generation**: Automatically generate CSS files with proper `@font-face` declarations
- **Slicing support**: Handle large fonts by splitting them into smaller chunks

## Inspection

Use `withFontContext(async (context) => ...)` for a scoped job, or manage a
reusable context explicitly with `createFontContext()` and `destroy()`.

- `@fontsource-utils/core/inspection`: inspect font bytes, summarize tables and coverage, and check weight and style support.
- `@fontsource-utils/core/variable`: select variable axis bundles.

## Building from sources

`buildFont(context, config)` accepts explicit source-bound targets and structured
character selections. Callers own source acquisition and distribution policy;
Core owns font transformation and matching CSS. Use `compileFont(context, config)`
when you need only binaries, faces and ordered entrypoints. Pass the latter
two to `renderCSSAssets` from `@fontsource-utils/core/css` to style them later.

```ts
import { readFile } from 'node:fs/promises';
import { buildFont, createFontContext, UnicodeSet } from '@fontsource-utils/core';

const context = createFontContext();
try {
  const result = await buildFont(context, {
    id: 'example-math',
    family: 'Example Math',
    targets: [{
      type: 'static',
      source: await readFile('ExampleMath-Regular.ttf'),
      weight: 400,
      style: 'normal',
    }],
    characters: [{ subset: 'digits', codepoints: new UnicodeSet('0123456789') }],
  });
  // result contains font bytes, resolved faces, and package CSS assets.
} finally {
  context.destroy();
}
```

Reuse a context across builds, then destroy it. Variable targets specify their
source, style, axis bundle, and axes; omitted axes are pinned to source defaults.
Use `axisDefaults` to pin omitted axes in static and variable outputs, for example
`{ opsz: 14, wdth: 100 }`. Target weight, style and retained axis ranges take precedence.
Import `inspectFont`, `FontInspection` and `FontInspectionAxis` from
`@fontsource-utils/core/inspection` instead of the package root.
`inspectFont` now returns a `UnicodeSet` in `coverage` instead of `unicodeRanges`.
Use `coverage.has(point)` for membership and `coverage.ranges()` for inclusive
intervals. For JSON, use `summarizeFont` from the same entry point to get
a CSS `unicodeRange` and codepoint count.

Use `characters: 'all'` to preserve complete source coverage, or provide
`{ subset, codepoints, sliceIndex? }` selections. Import `UnicodeSet` from
`@fontsource-utils/core` to use the same constructor as `inspectFont`.
For an existing array of code points, use `new UnicodeSet(points)`.

CSS ranges reflect the requested
codepoints present in each generated face; full-font faces omit the descriptor.
With explicit selections, set `includeRemainingCharacters: true` to add an
`extra` face for source characters outside the aggregate stylesheet's ranges.
This reserves the subset name `extra` and omits the face when nothing remains.

Builds default to WOFF2 and Glypht/HarfBuzz's web feature defaults: retain normal
shaping and positioning, and remove discretionary alternates. `featureSettings`
overrides individual feature retention; it does not activate those features in
CSS. Custom feature builds must start from original sources, since removed
features cannot be restored from an already-subsetted font. The Glypht versions
are pinned so an upgrade to this policy is deliberate and regression-tested.

Variable output faces include `axes` with the ranges and defaults actually
retained in each binary. Consumers should use these instead of the original
source's axes, which can include axes pinned away during the build.

This replaces the previous inferred source/weight/style cross-product and NAM
text inputs. Callers must now supply `targets` and `characters` explicitly.

## Converting formats

`convertFont(context, bytes, formats, filename)` requires the original filename.
For example, passing `Display.Bold.ttf` produces `Display.Bold.woff2` when
converting to WOFF2. Callers that previously omitted the filename must supply one.

## Standalone CSS generation

Import `@fontsource-utils/core/css` to generate CSS without loading the font
processing or WASM modules. It accepts resolved faces from a build or a versioned
artifact manifest; it does not fetch registry data, inspect binaries, or infer
filenames from subset names.

```ts
import { generateCSS, type FontFace } from '@fontsource-utils/core/css';

const faces: FontFace[] = [{
  subset: 'math',
  weight: 400,
  style: 'normal',
  isVariable: false,
  sliceIndex: 0,
  unicodeRange: 'U+2190-2300',
  sources: [{ format: 'woff2', filename: 'example-math-400-normal.woff2' }],
}];

const css = generateCSS('Example Math', faces, {
  display: 'swap',
  resolver: ({ source }) => `https://example.com/fonts/v1/${source.filename}`,
});
```

`generateCSS` renders the supplied faces in order as one stylesheet. Select
faces before calling it; it never expands weights, styles, axes, or subsets into
additional faces. Without a resolver, URLs use `./files/<filename>`.

`generateCSSAssets(family, faces, options)` applies the existing package
entrypoint rules to produce files such as `400.css`, `math.css`, and `index.css`.
For variable packages, pass `options.variable` with the axis definitions so the
generator can select the default `index.css` entrypoint.

Both functions preserve each face's Unicode range. An empty `unicodeRange`
deliberately omits the descriptor for an unrestricted face; it does not default
to Latin. Callers must supply coverage matching the referenced artifact.

To cache binaries separately, call `compileFaces(context, config)` with an
explicit `id` instead of a display family. `compileFaces` also accepts a
`characters` function that receives each source's `UnicodeSet` and returns its
selections once, even when several targets use that source. To plan stylesheets,
pass the faces and the original subset and slice names to `planBuildEntrypoints`
from `@fontsource-utils/core/css`.

`buildFont()` returns resolved `faces`, package `css`, and `entrypoints` mapping
CSS filenames to ordered indexes in `faces`. Persist that mapping alongside the
faces when serving published packages. To rerender an entrypoint, pass its
mapped faces to `generateCSS`. Replanning from faces alone can include a
standalone subset whose numbered slices were all empty. Metadata-based callers first use
`resolveFontFaces(config, axisKeys?)` to plan filenames and select variable
bundles, then pass the result to either generator. Axis selections use distinct,
case-sensitive metadata tags: omitted means all bundles, an empty list means none.
Rendering options only control display, URL resolution and minification; they
never select additional faces.

CSS serialization, face planning, and package entrypoints live in
`@fontsource-utils/core/css`. The CLI and registry previews use the same typed
`renderFontFaceRule` renderer. It takes a final family, style, weight, optional
stretch, ordered `{ url, format }` sources, and an explicit `unicodeRange`
(string or `null` for unrestricted coverage). Set `isVariable` to append the
`Variable` family suffix; an existing suffix is preserved. Source formats are
CSS hints such as `woff2`, `woff2-variations`, `truetype`, or `opentype`.

Rendering uses single-quoted family names, bare URLs and bare standard format
hints. Callers supply trusted URLs already safe for unquoted CSS. Legacy variation hints remain quoted. Supported formats are enforced by
TypeScript; a small local serializer escapes quotes, backslashes and line breaks.
`{ minify: true }` produces compact CSS directly, including through `generateCSS`
and the asset generators. Missing coverage is passed as `null`; the renderer
does not invent a Unicode range.

CSS output is covered by readable snapshots. Review changes to declarations,
Unicode ranges, filenames, and entrypoints before updating a snapshot; matching
a snapshot does not establish that the referenced binary has the claimed glyphs.

## License

MIT
