# Registry

Fontsource’s registry records which source fonts, variants, and subsets each family distributes. This repository stores the metadata and licenses in [`data/`](./data/), not the font binaries.

## Sync and validate

The [weekly sync](../.github/workflows/registry-sync.yml) generates and validates the registry before committing changes to `main`. To reproduce a snapshot locally, use the four repositories and exact commits in [`data/upstreams.json`](./data/upstreams.json). Use full Git history; the generator needs it to determine when each source changed.

Run from the repository root:

```sh
pnpm --filter '@fontsource-utils/registry' generate \
  <google-fonts-repo> <commit> <google-icons-repo> <commit> \
  <nam-files-repo> <commit> <font-files-repo> <commit>
pnpm --filter '@fontsource-utils/registry' validate
```

NAM supplies named repertoires and CJK slice strategies. For mixed text/emoji families whose emoji slices are missing from NAM, `data/google-web/` holds reviewed snapshots of the numbered faces from Google's modern CSS2 response. Refresh them deliberately with `node registry/scripts/google-emoji.ts <google-fonts-checkout> registry/data`, then regenerate and review the package outputs. Weekly sync replays those files offline; each definition records its request URL and response SHA-256. Only ranges are imported, not Google font binaries. The standalone static `emoji` import also retains the cmap union of the six promoted v5.3.1 families’ named emoji fonts. This fixed compatibility repertoire applies only to that import, never to the numbered faces fetched by ordinary stylesheets. Emoji-only distributions remain unsliced; a new family mixing CJK slicing and emoji requires review.

Each `data/families/<provider>/<id>/distribution.json` defines the public variants and subsets. Google sync follows upstream font revisions and reports removed weights, styles, and axis bundles in the job summary. See the [schema](./scripts/schema.ts) and [validator](./scripts/validator.ts) for the record format and checks.

## Build and release

The [archive workflow](../.github/workflows/registry-archive.yml) makes validated snapshots available to the API. To build web assets for one family from a snapshot without uploading anything:

```sh
pnpm --filter '@fontsource-utils/registry' artifacts abel --inputs /tmp/font-inputs --out /tmp/font-artifacts
```

Use `--revision` and a fresh input directory to select a different snapshot. The [web assets workflow](../.github/workflows/web-artifacts.yml) uploads with `--skip-current`: a matching published family pointer skips source downloads and compilation. Omit that flag to verify individual objects during an upload. The [font package plan](../.github/workflows/font-release.yml) compares completed artifacts with the package baseline but does not publish.

See [`package.json`](./package.json) for the other registry commands, including `check:font-files`, `typecheck`, and `test`.
