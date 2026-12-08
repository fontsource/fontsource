# Fontsource Utils Publish

This CLI is used to publish the Fontsource packages to NPM. It is not intended for use by end users.

Commonly used publishers cannot publish the sheer quantity of packages that Fontsource has, thus a custom solution is required. This package does not take feature requests unless it directly relates to Fontsource.

## Getting Started

```bash
# Install dependencies
npm install @fontsource-utils/publish

# Run the CLI and generate initial config
npx @fontsource-utils/publish init
```

# How It Works

1. Hash npm's publishable file list, including font binaries, paths, and package metadata. Only `version` and `publishHash` are excluded from change detection.
2. Set the selected version and hash, then pack once without lifecycle scripts. These are already-generated font packages.
3. Publish the tarball. A successful npm exit records the new baseline without a registry lookup. If npm fails, accept an already-published version only when its integrity matches the tarball.
4. Commit successful package directories. Failed packages retain their previous version and hash, and the command exits unsuccessfully.

To skip a package even during forced releases, set `"exclude": ["@fontsource/chiron-sung-hk"]` in `font-publish.json`. Entries match exact npm package names, not directories or family IDs; the variable package is unaffected.

For main-repository release orchestration, use `publish <version> --yes --no-git --report <path>`. The JSON report contains `published` package records and `failed` records, including partial failures. Keep it outside package directories. The workflow owns committing the verified directories; no GitHub token is required with `--no-git`.

The 0.5.x publisher uses SHA-256 rather than the 16-character hashes stored by 0.4.x. When upgrading an existing repository, the first normal patch release selects every eligible package with a legacy hash. If a catalog-wide release is intentional, no conversion or `--force` is needed: each verified publish records its new baseline. Run `changed` first to see the selection. Do not stamp local hashes onto unpublished changes just to suppress that first release.

`from-package` retries an explicitly selected version; it never overwrites a different npm payload.
