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
- `/download` reads pinned prepared artifacts and checks the downloaded bytes.
- `/replay` reconstructs or verifies local trees. Verification never repairs its input.
- `/storage` stages output and caches verified objects.

Version selection and npm publication belong to the publisher. Test the package
format through the [CLI](../cli/README.md) with `pnpm --dir packages/cli test`.
