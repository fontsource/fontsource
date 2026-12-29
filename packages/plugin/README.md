# @fontsource/plugin

**Write CSS. Fontsource self-hosts the fonts.** This private workspace
package isn't published. [Build it locally](./ARCHITECTURE.md#local-development).

## Set up once

On **Vite 8**, add `fontsource()` after your CSS generators. Use the Vite
plugin even if your framework also runs PostCSS. Without Vite, use
[standalone PostCSS](#standalone-postcss) instead. Don't enable both.

```ts
// vite.config.ts
import fontsource from '@fontsource/plugin/vite';
import { defineConfig } from 'vite';

export default defineConfig({ plugins: [fontsource()] });
```

```css
body { font-family: Inter, sans-serif; }
.price { font-variant-numeric: slashed-zero; }
```

No per-font packages, imports or registration. Fontsource emits WOFF2 files,
licenses and `@font-face` rules. Your CSS controls OpenType features.

## Choosing fonts

Fontsource reads the first family in `font-family` and `font`, including
custom properties. It skips fallback names and unused tokens. Vite sees the
whole client build, or just the styles requested so far during development.

- **In CSS:** write the family name. Nothing else is required.
- **Only in templates, a CMS or JavaScript:** list the names in `include`.
  Fontsource doesn't scan templates or load arbitrary fonts at runtime.
- **Customize a family:** use `fonts`. Settings alone don't request a font.
- **Manage it yourself:** provide an `@font-face` or set the family to
  `false`. Both take precedence over `include`.

```ts
fontsource({
  include: ['Open Sans'],
  fonts: {
    Inter: { weights: [400, 700] },
    Roboto: false,
  },
})
```

By default you get all styles and weights, preferring variable fonts.
Browsers use Unicode ranges to request the faces they need. Only narrow a
selection when you know what **all** the text needs.

| Family setting | Effect |
| --- | --- |
| `weights: [400, 700]` | Two static weights or a continuous 400–700 variable range. One weight pins the axis. |
| `axes: { opsz: [14, 24] }` | Retain a range on another design axis. |
| `styles: ['normal']` | Omit italic faces. |
| `subsets: ['latin']` | Limit coverage. For fixed text like a logo, use `characters` instead. |
| `features: ['ss01']` | Keep extra features beyond those detected in CSS. Use `'all'` to keep all available features. |
| `metrics: 'normalize'` | [Align vertical metrics](#consistent-vertical-metrics) across faces. |

Top-level `display` defaults to `'swap'`. Set `fallback: false` to leave
stacks untouched. Adjusted local fallbacks cover only generated text, not
icons, symbols, math-only or emoji-only families. Tokens shared with
non-font properties like `content` keep their original value.

### Diagnostics

TypeScript suggests catalog names. Family settings also autocomplete for
different casing and valid package aliases like `Inter Variable`. A static-only
family like Abel won't match `Abel Variable`.

A likely typo in CSS gets a suggestion, never a rewrite or download. Use
`fonts: { Intre: false }` to silence an intentional name. Invalid options
and unsupported selections fail before downloads, even for unused families.

Set `report: true` to see the cache directory, font origins, weights and
unique WOFF2 sizes emitted, **not** browser downloads. Vite reports only at
build time. PostCSS writes to stderr, keeping stdout clean.

## Builds and caching

Browsers load fonts from your deployment. Ship the licenses too. At build
time, pinned WOFF2 files can come from the cache, an installed Fontsource
package or the registry. Each must match its catalog SHA-256. With no
matching pin, Fontsource uses verified originals and compiles locally.
A download integrity failure stops the build.

### Local rebuilds

`node_modules/.cache/fontsource` is relative to the Vite root or PostCSS
working directory. Both adapters can share it. Reports distinguish:

- **Prepared cache:** verified precompiled files.
- **Build cache:** the same compilation, even if display or fallbacks change.
- **Source cache:** a new compilation without downloading the originals.

`npm ci` deletes `node_modules`. To keep the cache across local reinstalls,
set `cacheDir: '.cache/fontsource'` and exclude it from Git and published files.

### CI and offline builds

**Restore the entire Fontsource cache after installing dependencies.**
The package-manager cache doesn't include these downloads. For example,
between install and build in GitHub Actions:

```yaml
- uses: actions/cache@v6
  with:
    path: node_modules/.cache/fontsource
    key: fontsource-${{ runner.os }}-${{ hashFiles('pnpm-lock.yaml', 'src/**', 'vite.config.*', 'postcss.config.*') }}
    restore-keys: fontsource-${{ runner.os }}-
```

Adjust the path and input globs for your project. [GitHub caches are immutable](https://github.com/actions/cache/blob/main/tips-and-workarounds.md#update-a-cache);
the prefix lets a changed build reuse previous fonts. Restore only trusted
caches. Checksums detect damage, not malicious writers.

After warming the cache, `offline: true` forbids font downloads. Missing
inputs fail the build unless matching pinned files are installed. Offline
builds can use a read-only cache but won't persist new compilations there.
Keep the output directory writable.

## Vite output

### Vite preloads

Only the Vite adapter can add preload links to HTML. Set `preload: true`
on a family to opt in. Vite preloads at most one unsliced normal face per
family per page, based on static imports. Lazy imports and unused
theme variables don't trigger preloads. Families in `include` qualify on
every page. Ambiguous URLs are skipped. For SSR, let the renderer choose.

### Libraries

Ship your usual stylesheet with its WOFF2 files and licenses, preserving
relative paths. Consumers need neither Fontsource nor a second stylesheet.
Use a non-root Vite `base` only for a fixed asset location.

### Server-rendered pages

Keep your existing template helpers. Link a CSS entry using its manifest
`file`. For JavaScript entries, load the stylesheets listed by Vite,
including the ones on static imports. Deploy the whole build directory.

| Pipeline | Example |
| --- | --- |
| Laravel / Blade | `@vite(['resources/css/app.css', 'resources/js/app.js'])` |
| Rails / Vite Ruby | `<%= vite_stylesheet_tag "app.css" %>` |
| Django / django-vite | `<link rel="stylesheet" href="{% vite_asset_url 'src/app.css' %}">` |
| WordPress / Sage | Keep the theme's Blade entries and the editor's `Vite::asset('resources/css/editor.css')`. |

Standalone CSS inputs need CSS splitting. Don't register a family twice,
for example with Laravel's font provider. When JS imports CSS across origins
in development, set Vite's `server.origin` to the browser-facing Vite origin
and allow the page in `server.cors`. Laravel sets the origin automatically.
With a same-origin proxy, leave it unset.

## Standalone PostCSS

Run after imports and utilities have expanded into one document.

```js
// postcss.config.mjs
import fontsource from '@fontsource/plugin/postcss';

export default { plugins: [fontsource()] };
```

Assets go in `fonts/` beside the output CSS (`to`), or under the working
directory for streams without `to`. Rebuilds leave identical files alone.
If a pipeline moves the CSS, set the published directory and URL explicitly.
For example, with Hugo running at the site root and serving `static/` under
`/blog/`:

```js
fontsource({ outputDir: 'static/fonts', publicPath: '/blog/fonts/' })
```

An absolute `outputDir` is independent of the output CSS location.

## Consistent vertical metrics

`metrics: 'normalize'` applies the reference face's `hhea` metrics via
`ascent-override`, `descent-override` and `line-gap-override`. The reference
is a normal variable or regular 400 face, otherwise the first selected
face. The local fallback uses the same reference. Binaries and author-owned
faces stay unchanged. Browsers without descriptor support keep native
metrics. Check tight line heights after opting in.

See [architecture and regression cases](./ARCHITECTURE.md) for limitations.
