# Font distribution

The registry and local CLI resolve inputs and verify stored objects. This
private package takes no paths, storage clients or credentials.

```ts
const plan = planFamily(family, definitions, kind);
const binary = await compileFamily(context, plan.compilation, sources);
const { faces, entrypoints } = planOutput(plan, binary.faces);
```

- Load the definitions from `requiredDefinitions(family)` and resolve effective
  coverage before planning. Local builds pass `'submission'` as the fourth
  argument to `planFamily`: only symbol submissions inherit legacy imports.
- Cache binaries by compiler identity and `plan.compilation`. Changing the
  preferred subset only requires recompilation if it changes binary inputs
  such as effective coverage.
- For a new artifact, always call `planOutput` with fresh faces or verified
  faces from a matching compilation. Render files from the face inventory
  and stylesheets from the ordered entrypoints. Serve existing releases
  from their pinned manifests without replanning.

## Standalone files

CJK variable packages expose named files for direct imports. Their coverage
can differ from the numbered slices. Mixed emoji families ship a combined file
only for the static `emoji.css` import. Aggregate stylesheets use the slices
in both cases. Changing bundle order must not remove a file.
