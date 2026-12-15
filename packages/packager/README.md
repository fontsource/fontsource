# Font package assembly

This private workspace turns processed fonts or prepared artifacts into the same
package layout. The CLI bundles it at build time. Other workspace tools use its
TypeScript exports directly. Pin the Fontsource commit, not the placeholder
workspace version, when reproducing a build.

Use the root `pnpm install --frozen-lockfile`. For a focused checkout, include
both schema owners (`registry/views.ts` and `api/shared/`) in the install:

```sh
pnpm --filter '@fontsource-utils/registry...' --filter api install --frozen-lockfile
pnpm --dir packages/packager typecheck
```

- `@fontsource-utils/packager` renders package text, CSS, Sass and inventories.
- `/content` hashes package contents independently of version stamps. `/identity`
  identifies the renderer and computes expected hashes from pinned registry inputs.
- `/download` reads pinned prepared artifacts and checks the downloaded bytes.
- `/replay` verifies package text and inventories or materializes packages for the publisher. It never repairs its input.
- `/storage` stages output and caches verified objects.

Version selection and npm publication belong to the [publisher](../publish/README.md). Test the package
format through the [CLI](../cli/README.md) with `pnpm --dir packages/cli test`.
