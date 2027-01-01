# Contributing to Fontsource

Thanks for supporting Fontsource!

> Please note that this project is released with a [Contributor Code of Conduct](https://github.com/fontsource/fontsource/blob/main/CODE_OF_CONDUCT.md). By participating in this project you agree to abide by its terms.

- [Contributing to Fontsource](#contributing-to-fontsource)
  - [Questions](#questions)
  - [Issues and Pull Requests](#issues-and-pull-requests)
    - [Submitting an Issue](#submitting-an-issue)
    - [Submitting a Pull Request (PR)](#submitting-a-pull-request-pr)
  - [Development](#development)
    - [Useful Scripts](#useful-scripts)
    - [Website Development](#website-development)
  - [Package Releases](#package-releases)
  - [Submit Documentation](#submit-documentation)

## Questions

For general support or questions, please make a [Discussion](https://github.com/fontsource/fontsource/discussions/new) instead. Issues should be used for bug reports or feature and font requests.

## Issues and Pull Requests

### Submitting an Issue

Before submitting an issue, search the issue tracker for existing reports and available workarounds.

Bug reports should include enough information to reproduce the problem, including the device, browser, and third-party libraries involved. A minimal reproduction may also be required. Reports without enough information may be closed.

You can file issues by filling out an [issue form](https://github.com/fontsource/fontsource/issues/new/choose).

### Submitting a Pull Request (PR)

1. Before you submit a PR, please search the repository for an open or closed PR that relates to your submission.
2. Fork the fontsource/fontsource repository (click the <kbd>Fork</kbd> button at the top right of this page).
3. Clone the repository locally before creating your own branch.

    ```shell
    git clone https://github.com/fontsource/fontsource.git
    git checkout -b my-pr-branch main
    ```

4. Create your patch or feature addition and update the relevant [tests](#testing).
5. Use a [Conventional Commit](https://www.conventionalcommits.org/) pull request title.
6. Ensure all tests and checks pass.
7. On GitHub, open a pull request against `fontsource/fontsource`'s `main` branch.

    If we request changes:

    - Make the requested updates.
    - Re-run the relevant checks.
    - Rebase your branch and update the pull request:

      ```shell
      git rebase -i main
      git push --force-with-lease
      ```

8. After your pull request is merged, you can safely delete your branch and pull changes from the main repository.

## Development

Fontsource is a Node.js and TypeScript monorepo. The pinned Node.js and pnpm versions are available through [mise](https://mise.jdx.dev/).

```shell
mise install
pnpm install --frozen-lockfile
mise run check
```

The project uses pnpm workspaces, so package tooling, the API, and the website install together.

### Checks

`mise run check` runs the CI checks in sequence so builds can safely share one checkout. For a focused run, use `mise run` with `check-lint`, `check-packages`, `check-api`, `check-website`, `check-registry`, or `lint-workflows`. The API check includes `mise run check-sdk`, which compares the checked-in document and client with fresh output in a temporary directory. Use `mise run generate-sdk` only to intentionally update them.

CI runs on stacked PRs too. The `workspace checks` status requires every workspace check to pass. Use `pnpm pack:check` to build and check the public packages, including a TypeScript consumer that runs against the actual core tarball.

To check rebuild scope, run `mise run artifact-identities > /tmp/before.json` before editing and repeat with `/tmp/after.json` afterward. Compare them with `git diff --no-index /tmp/before.json /tmp/after.json`. Use the same Node version and a complete registry checkout. This compares build inputs for live families, not generated font bytes. Retired families keep their last published artifacts.

Run `pnpm check:rules` to check lint fixtures, workspace dependencies and TypeScript coverage. Keep shared package policies in `@fontsource-utils/formats`. Pass JSON directly to a schema or use `parseJson` from `@fontsource-utils/formats/json` to keep it typed as `unknown` until validation.

If you simplify a function listed in `lint/complexity.test.mjs`, lower its score there. When it reaches the default limit, remove the entry and its file override in `biome.json`.

When reviewing a change, use the checks for mechanical rules and focus on behavior, ownership and compatibility. Retest changed contracts after a fix. Stop when the relevant checks pass and no concrete regression or unresolved design decision remains.

Run `mise tasks` to list operations. Use `mise run dev` for the website, `mise run build` for a local build without source-map uploads, `mise run test` for tests and `mise run fix` for safe Biome fixes.

### Testing

Test the result a caller sees, such as a generated file, response or failure. Prefer real inputs from `@fontsource-utils/font-fixtures`, temporary directories and local Worker bindings. Leave retry timing and other dependency internals to their own suites.

For offline font builds, start with `abelFixture()`, `recursiveFixture()` or `slicedRecursiveFixture()` from `@fontsource-utils/registry/testing`. Each returns a fresh source and registry snapshot. Pass the fixture to `mockPreparedRegistry(root, fixture)` to build and serve its artifacts. Use `@fontsource-utils/registry/testing/publication` for published data without a build.

Snapshot small, stable outputs once. Prefer a file snapshot for generated CSS or JSON, and a named snapshot for a short inventory or API response. Checks never create missing snapshots. To update one deliberately, run `pnpm exec vitest run path/to/file.test.ts --update` in its workspace and review the diff. Keep explicit checks for errors, integrity, permissions, conditional requests and side effects.

For temporary files, `temporaryDirectory(name)` from `@fontsource-utils/testing/files` cleans up when the test finishes. Use `createGitRepository(name)` and `commitAll(repo, message)` from `@fontsource-utils/testing/git` when a test needs real history.

For HTTP in Node Vitest suites, import `http` and `server` from `@fontsource-utils/testing/http` and register handlers in the test:

```ts
server.use(http.get('https://example.org/font', () => new Response(null, { status: 404 })));
```

Worker tests use [their own MSW setup](api/tests/network.ts). Both setups reset handlers between tests and fail unexpected outbound HTTP requests. Keep the real API client in the test instead of mocking SDK methods or replacing `fetch`.

### Package scripts

-   `pnpm check` - Checks formatting and lint rules.
-   `pnpm typecheck` - Typechecks every workspace.
-   `pnpm test` - Runs tests.
-   `pnpm build` - Builds every workspace that defines a build.
-   `pnpm ci` - Alias for `mise run check`.

### Website Development

More details can be found in the [README.md](https://github.com/fontsource/fontsource/tree/main/website#readme) of the `website` directory.

## Package Releases

Release Please maintains one release PR for CLI, Core, the Fontsource plugin and SCSS. The API SDK is private to the workspace. Use Conventional Commit titles: `fix` for patches, `feat` for features and `!` for breaking changes. Each package has its own version and changelog.

Merge the release PR to publish. After CI passes on `main`, Release Please creates a GitHub release and tag for each updated package (for example, `core-v0.8.0`). The same CI run verifies each new tag against the tested commit and publishes the matching package to npm. Core publishes before the CLI and plugin. If publication fails, check npm first, then rerun only the failed jobs in that CI run.

Configure npm trusted publishing for `.github/workflows/ci.yml` on each public package with the `npm` environment. Restrict all release environments to the `main` branch. Keep GitHub App credentials in `release`, staging storage credentials in `registry-build`, and promotion, KV and search credentials in `catalog`. Environment declarations alone don't restrict repository secrets.

Run `mise run lint-workflows` before changing automation. Arbitre checks the pedantic profile and the action allowlist in `.github/arbitre.yaml`. Pin actions to full commit SHAs and update the Linux x64 binary checksum when upgrading mise.

The CLI uses the `next` npm tag; other tooling uses `latest`. Font packages are published separately from the font-files repository.

## Submit Documentation

Website documentation lives under [`website/docs`](https://github.com/fontsource/fontsource/tree/main/website/docs). Edit the relevant Markdown file and preview the website locally when practical.

When adding a page, also update the nearest [`meta.json`](https://github.com/fontsource/fontsource/blob/main/website/docs/meta.json) so it appears in the documentation sidebar.
