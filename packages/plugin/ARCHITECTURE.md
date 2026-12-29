# Font integration boundaries

The adapters decide **where CSS is visible** and **how to emit assets**. The
shared code decides **which faces exist**, compiles them, and renders their
CSS. A new adapter should supply those two boundaries, not another resolver.

## Local development

From the repository root, run `pnpm --filter '@fontsource/plugin...' build`
and `pnpm --dir packages/plugin test`. Set `FONTSOURCE_BROWSER=1` to run
the backend delivery test with an installed Chrome.

## From a declaration to a browser request

1. `css-values.ts` reads CSS values. `discover.ts` follows references and
   excludes author-owned families before resolving catalog entries. The same
   reference walk scopes HTML preloads without compiling fonts.
2. `selection.ts` maps requests to compiler inputs. `compile.ts` returns
   faces, measurements and a map of WOFF2 bytes whether the source is a
   prepared artifact, a local build or its cache.
3. `transform.ts` renders faces and emits fonts and licenses through the
   adapter. PostCSS can edit stacks directly. Vite must defer fallback
   bindings until every stylesheet has had a chance to declare its own face.

### Why standalone CSS entries need special handling

A JS entry can advertise a companion sheet through Vite's chunk metadata.
[Vite Rails](https://github.com/ElMassimo/vite_ruby/blob/main/vite_rails/lib/vite_rails/tag_helpers.rb)
and [Sage's editor](https://github.com/roots/sage/blob/main/app/setup.php)
can instead link a CSS entry by URL alone. An extra manifest field isn't
enough, and editing the asset after extraction would leave its hash stale.

Vite 8 has no public hook between graph discovery and CSS extraction.
`vite-entries.ts` wraps [Vite's CSS collector](https://github.com/vitejs/vite/blob/v8.4.4/packages/vite/src/node/plugins/css.ts)
to index the final client CSS after other transforms. On the first
`renderChunk`, use the rendered module lists for the entire output. Removed
modules must neither download fonts nor claim ownership of a family. All
chunks wait for the same render before Vite extracts, minifies and hashes CSS.

Each split sheet resolves its own font declarations against the graph's
custom properties. Replay the collector with those face rules on one module
per sheet, or once for merged CSS. WOFF2 files stay external. Put runtime
inclusions directly in application entry styles, not unrelated lazy chunks.
Only entries without a stylesheet for those inclusions and inline HTML
styles need a companion. Standalone CSS entries remain self-contained.
Check Vite's export scoping (`cssScopeTo`) before using a module as a
stylesheet: Vite can still drop it from a rendered chunk. Don't let Vite's
SSR manifest turn every Unicode slice into an implicit preload.

Treat `vite:css-post` and `__VITE_ASSET__` as private interfaces: check both
CSS transformers, custom asset paths, library builds, mixed HTML/CSS inputs
and the browser test on Vite upgrades.

In development, JS-imported CSS lives in the page's origin. `vite-dev.ts`
uses Vite's configured origin for the import. Font URLs in that external
stylesheet resolve against the stylesheet's own origin.

## Decisions backed by failure reports

The linked reports include closed issues. They describe regression cases,
not necessarily bugs still present in the other projects.

- **Discover before compiling.** A family, its theme token, an existing
  `@font-face` and a feature utility can live in four different CSS modules.
  Collect declarations, follow referenced custom properties with cycle
  protection, and only resolve primary families. Additive feature retention is
  safer than assuming an absent rule proves a weight or glyph is unused.
  [Nuxt #209](https://github.com/nuxt/fonts/issues/209),
  [#291](https://github.com/nuxt/fonts/issues/291),
  [Fontaine #446](https://github.com/made-in-common/fontaine/issues/446),
  [#909](https://github.com/made-in-common/fontaine/issues/909).
- **Keep runtime selection finite.** Explicit inclusion covers known CMS or
  inline families. CSS never supplies a download URL. A missing configured
  family is an error; an unknown name in ordinary CSS may be a system font.
  [Nuxt #602](https://github.com/nuxt/fonts/issues/602),
  [#775](https://github.com/nuxt/fonts/issues/775).
- **Use pinned source plans, not guessed filenames.** The registry owns
  axis availability, subset boundaries, ordered slices and licenses. Do not
  add a full file after the sliced faces or silently replace multilingual
  coverage with Latin. Emit WOFF2, not a list of redundant legacy formats.
  [Unifont #314](https://github.com/made-in-common/unifont/issues/314),
  [#374](https://github.com/made-in-common/unifont/issues/374),
  [#569](https://github.com/made-in-common/unifont/issues/569),
  [Nuxt #927](https://github.com/nuxt/fonts/issues/927).
- **Separate original identity, compilation and presentation.** Share a
  pending read by cache path and source hash. Retry transport failures via
  the registry client; never accept a hash mismatch. Key binary output by
  compiler version, plan and selection. Render URLs, metric overrides,
  display and preload policy afterward. Never clear the cache at startup.
  Compiled cache records include the selection key inside the checksum so
  a misplaced entry can't satisfy a different request. Older prototype
  records without that key are misses. Keep `sources/` when restoring
  caches so they can be rebuilt offline; keep `prepared/` for pinned faces.
  These checks detect corruption, not deliberate changes by a cache writer.
  [Unifont #240](https://github.com/made-in-common/unifont/issues/240),
  [#583](https://github.com/made-in-common/unifont/issues/583),
  [Nuxt #864](https://github.com/nuxt/fonts/issues/864),
  [#962](https://github.com/nuxt/fonts/issues/962).
- **Measure the original, limit the fallback to emitted coverage.** A CJK
  slice isn't a reliable source of Latin widths. A resized local font must
  not replace the rest of the stack outside the webfont's coverage. Don't
  label an upright regular local face as italic or bold.
  [Astro #18979](https://github.com/withastro/astro/issues/18979),
  [#18796](https://github.com/withastro/astro/issues/18796),
  [Nuxt #977](https://github.com/nuxt/fonts/issues/977),
  [Fontaine #938](https://github.com/made-in-common/fontaine/issues/938).
- **Availability is not preload eligibility.** Vite can share a stylesheet
  across entries. Record each entry's static module closure before Vite
  removes pure CSS chunks. Resolve tokens in that closure for preload
  selection. Never attach all binaries to all SSR chunks. Hash generated CSS
  after resolving URLs; never patch already hashed application CSS.
  [Unfonts #94](https://github.com/stafyniaksacha/unplugin-fonts/issues/94),
  [Next.js #101263](https://github.com/vercel/next.js/issues/101263),
  [Astro #15841](https://github.com/withastro/astro/issues/15841),
  [Nuxt #978](https://github.com/nuxt/fonts/issues/978).
- **Bound work in watch mode.** Load catalog pages on demand. Retain
  detached font declarations rather than application stylesheets. Share
  the current dev render and allow requests for the immediately preceding
  set of content-hashed assets while HMR swaps styles.
  [Astro #15318](https://github.com/withastro/astro/issues/15318),
  [Nuxt #400](https://github.com/nuxt/fonts/issues/400).

## Pinning prepared files (maintainers only)

The ordinary workspace build is offline. Without a trusted inventory, it
generates source plans only. Supply both directories from a trusted registry
`build-artifacts` run to build a plugin with precompiled matches:

```sh
FONTSOURCE_REGISTRY_INPUTS=/absolute/path/to/font-inputs \
FONTSOURCE_REGISTRY_ARTIFACTS=/absolute/path/to/font-artifacts \
pnpm --dir packages/plugin build
```

The catalog builder checks the frozen plan and processor identity, then pins
the default selection's ordered faces, metrics, package name, file hashes and
immutable URLs. It doesn't bundle the binaries. Building again without the
inventory removes the pins.

A narrower subset, style or static weight selection can reuse complete
pinned files only when restoring the omitted faces reproduces the exact
build key and the metrics reference hasn't changed. A new axis range,
character string or feature set requires local compilation.

Look for each digest in the prepared cache, previous local compilations and
installed package exports before requesting the pinned URL. Don't execute
the installed package or use its manifest to decide which bytes to trust.
Only the pinned face metadata and verified bytes are reused. A missing
prepared file (404) falls back to verified originals. A network integrity
failure stops the build. Offline mode never makes a request.

## Limits to test before expanding support

- Vite treats the client build as one family namespace, even across HTML
  entries. Per-entry preloads don't imply per-route subsetting. Two pages
  that want different, conflicting definitions of one name need separate
  family names or builds. PostCSS only sees one expanded document.
- Static reachability is not proof of above-the-fold usage. Navigation,
  user-selected themes, conditional CSS, runtime CDN origins and SSR hints
  require renderer knowledge. Test the consuming framework before promising
  route-level behavior. [Fontless #817](https://github.com/made-in-common/fontaine/issues/817),
  [Nuxt #968](https://github.com/nuxt/fonts/issues/968).
- A local source provider, arbitrary remote providers, and runtime discovery
  would each need a separate trust and versioning contract. They are not
  implied by support for existing author-owned faces.
- Check cold builds of large static families and CJK repertoires separately
  from browser download sizes. Catalog paging does not make compiling all
  variants free. Keep explicit controls for known repertoires and weights.
