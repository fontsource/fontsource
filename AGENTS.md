# AGENTS.md

## Project Overview

Fontsource is a Node.js/TypeScript monorepo for self-hostable font packages, shared font tooling, Cloudflare API workers, and the Fontsource website/docs.

- `packages/*` contains shared libraries and CLI/publishing tooling.
- `api` contains the combined Cloudflare API worker, artifact builder, and shared API utilities.
- `website` contains the React Router/Vite web app and MDX documentation.
- Preserve self-hosted font package behavior, metadata semantics, generated CSS/assets, package exports, and publishing behavior unless the task explicitly changes them.

## Working Principles

- Make the smallest task-scoped change that solves the problem.
- Follow nearby package, worker, component, and test style before introducing a new pattern.
- Avoid drive-by refactors, broad formatting churn, file moves, renames, and dependency churn.
- Preserve public package APIs, API response shapes, cache headers, worker bindings, website routes, and generated package output unless the task requires changing them.
- Prefer existing workspace utilities and scripts over new tooling.
- Treat `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `mise.toml`, `biome.json`, `tsconfig.json`, and `.github/workflows/*` as sources of truth.

## Package boundaries

- Start with a function or module. Extract a private workspace package when it owns an independent contract used across packages or isolates a runtime. Keep public npm releases opt-in.
- Import a workspace's declared exports, including from tests. Declare direct dependencies, even when a bundler, Sass or a fixture loads them indirectly. Keep the graph acyclic; never reach into a sibling's source or tests.
- Give each rule one owner. Keep decisions and transformations independent of credentials, checkout paths and CI. Test observable outputs and failures, not call sequences. Prefer platform APIs and installed dependencies when their semantics match.
- Use mise for discoverable repository tasks, pnpm for package operations, and thin commands for argument parsing, I/O and reporting. Workflows own permissions, credentials, artifacts, approvals and release order. Do not execute additional checkout code with publishing credentials.
- Keep checks non-destructive. Use `mise run check-sdk` to compare generated files and `mise run generate-sdk` to update them. Never cache publication or integrity decisions.

## Tooling and Commands

Use pnpm as the package manager and Node.js as the runtime. `mise.toml` and the root `packageManager` field pin their versions.

- Install dependencies: `pnpm install`.
- Root build: `pnpm build`.
- Root tests: `pnpm test`.
- Root coverage: `pnpm test:coverage`.
- Run `pnpm check` for formatting and linting; warnings and errors both fail. Use `pnpm fix` to apply safe fixes, then rerun `pnpm check`.
- Use `mise run check` for complete local validation. For a focused CI job, use `mise run check-lint`, `check-packages`, `check-api`, `check-website`, `check-registry`, or `lint-workflows`. Reuse these tasks instead of writing ad hoc check scripts.

Useful focused commands:

- Core package: `cd packages/core && pnpm typecheck` or `pnpm test`.
- Website: `cd website && pnpm dev`, `pnpm build`, or `pnpm typecheck`.
- Existing API workers: `cd api/<worker> && pnpm dev`, `pnpm test`, or `pnpm test:coverage` when the package defines them.
- Combined worker API: `cd api && pnpm dev`, `pnpm test`, `pnpm typecheck`, or `pnpm cf-typegen`.

Publish, deploy, release, upload, and version operations exist for CI and maintainers. Do not run `npm publish`, `deploy`, `deploy:staging`, `wrangler deploy`, `flyctl deploy`, or upload commands unless explicitly requested.

## TypeScript and Monorepo Style

- Use modern TypeScript consistent with local `tsconfig.json` and surrounding code.
- Preserve ESM/module conventions in nearby files.
- Keep exported/public types readable; avoid `any` and broad assertions unless the boundary or nearby code already requires them.
- Prefer package-local helpers before adding cross-package abstractions.
- Do not make workspace-wide changes for a local task.
- Add dependencies only when clearly required and approved by the task.
- Workspace package exports, `bin` entries, and `files` lists define public package boundaries; change them deliberately.

## Testing

- Before adding a test, identify a regression the existing suite would miss. Extend the nearest input/output case first. If it already catches the failure, add nothing. Choose the cheapest reliable check; weigh runtime, flakiness and maintenance.
- Favor public outputs: API responses, headers, generated CSS, fonts and archives. Do not add frontend interaction, reactive-store, internal orchestration or cache-mechanics tests by default.
- Prefer real functions, stores, local font/archive fixtures, and runtime bindings. Mock external, expensive, nondeterministic, or controlled-failure boundaries. Never reimplement production algorithms or state machines in test doubles.
- Use MSW for external HTTP in Vitest: import `http` and `server` from `@fontsource-utils/testing/http` in Node or use `api/tests/network.ts` in Workers. Exercise the real client. Do not replace global fetch. Register only the requests each scenario needs.
- Inspect the final artifact. A filename or changed hash alone cannot prove the contents are right. Check [unpacked files](api/container/artifacts.test.ts) or [uploaded bytes](packages/registry/src/build-artifacts.test.ts). Select files by path and faces by axis. Rely on array positions only when order matters. Never compute the expected result with the production helper under test.
- Snapshot short, stable JSON outputs. Name distinct snapshots in one test, normalize only unstable values and avoid duplicate assertions. Keep explicit checks for security, integrity, conditional requests and public failures.
- Leave retry scheduling and other dependency mechanics to their owners. Assert calls, order or counts only to protect a protocol, cost or side effect, such as never repeating an upload.
- Delete redundant tests and incidental implementation assertions while preserving meaningful public API, generated-output, security, and compatibility protection. Do not add tests merely to raise coverage percentages.
- Run Worker tests through `@cloudflare/vitest-plugin` with local KV/R2/D1 bindings; use Istanbul coverage. Run container tests in the Node configuration with V8 coverage. Keep Vitest and provider versions compatible with their runtime plugins.
- Keep the website suite in Node. Adding browser or end-to-end infrastructure requires a concrete, agreed output gap; distinct UI state coverage alone does not justify it. Accept reduced internal coverage rather than rebuilding removed tests at another layer.
- Tests must run independently. Reset modified storage and network handlers between scenarios; Cloudflare storage isolation is per file. Prefer controlled promises over sleeps and polling loops.
- Keep tests near the owning feature. Start with targeted checks; use broader root checks for cross-workspace changes. Coverage reports should include unimported owned source files and exclude generated code and test infrastructure.
- If local validation cannot run, explain why and give the next-best command.

### CSS regression tests

- **Default to a complete CSS snapshot when generated CSS is the contract.** Extend the smallest existing case that reproduces the regression. Snapshot what the consumer receives, such as a [package stylesheet](packages/core/tests/css.test.ts), [CDN response](api/tests/cdn.test.ts) or [file inside a download](website/app/features/font-tools/characters.test.ts).
- Use `toMatchFileSnapshot` with a descriptive `.css` filename (`.css.snap` on the website) or [an inline snapshot](website/app/utils/font-preview.test.ts) for one short rule. Prefer these over substring checks, regexes, rule counts or reconstructing expected CSS. Review the diff for rule order, source fallbacks, URLs and Unicode ranges. Remove assertions and tests the snapshot supersedes.
- Snapshot equivalent outputs once and assert aliases match. For [large slice sets](packages/scss/tests/mixins.test.ts), snapshot a representative selection and check the full set against independent data. Keep [font coverage checks](packages/registry/src/build-artifacts.test.ts) and other guarantees the CSS cannot prove.

### Test building blocks

Check these before writing a mock. Put reusable mock behavior and cleanup in the owning helper, not in individual tests. Keep fixture data independent of runtime setup. Keep scenario inputs, one-off failures and assertions in the test. Compose only what the scenario needs; avoid a shared mutable default, a universal setup function or production seams for tests.

- **Node:** Use `@fontsource-utils/testing/files` for `temporaryDirectory` and `writeFixture`, `@fontsource-utils/testing/git` for `createGitRepository` and `commitAll`, and `@fontsource-utils/testing/npm` for `mockNpmRegistry`, `serveTarball` and `mockNpmClock`.
- **Fonts:** Use [`@fontsource-utils/font-fixtures`](packages/font-fixtures/index.ts) for fresh inputs. Use `fontBytes` to find the file named by a face and `inspectFont` to check its properties. For binary details it doesn't expose, reuse `fontTable` on decoded bytes as in the [processor tests](packages/core/tests/processor.test.ts).
- **Font verification:** Use the [verify-fonts skill](.agents/skills/verify-fonts/SKILL.md) before writing browser probes. Run `mise run check-fonts` for offline output checks and `mise run verify-fonts -- --changed --json` for affected real fonts. Give verification subagents the specific family/group and a baseline directory when available. Run one verifier per checkout; it parallelizes internally.
- **Registry:** Pass a fresh `abelFixture()`, `recursiveFixture()` or `slicedRecursiveFixture()` to `mockPreparedRegistry(root, fixture)` from `@fontsource-utils/registry/testing`. Use `@fontsource-utils/registry/testing/publication` for data without a build. For storage, call `setupRegistryR2()` before importing the client; compose handlers from `packages/registry/src/fixtures/r2.ts` inside the registry. Only archive tests should replace R2 with `fixtures/archive-storage.ts`.
- **CLI, recipes and publishing:** Use `packages/cli/tests/fixtures/registry.ts` for an isolated workspace or download failures. For recipes, use `packages/recipes/tests/github.ts` for releases and `packages/recipes/tests/registry.ts` for local family status. Keep the command guard in `packages/publish/tests/npm.ts`: only offline, script-free packing may run for real. Configure its `upload` spy instead of spawning npm.
- **API and website:** In Workers, use `api/tests/helpers.ts` for `setupWorkerTest`, `dispatch`, `mockBuiltFiles` and `mockBuildFailure`; use `network.ts` for upstream responses and `package-view.ts` for publication data. Use `api/container/tests/` for Node container builds, tarballs and upload capture. For website SDK calls, use `serveApi` from `website/test/api.ts`.

## Website

- Follow the existing React Router, Vite, MDX, Mantine, CSS module, and Cloudflare Worker conventions in `website`.
- Keep routes, docs layout, `website/docs/**/meta.json`, metadata, cache headers, and loader behavior stable unless the task changes them.
- For docs-only changes under `website/docs`, avoid duplicating setup text that already lives in README files.
- Before adding or changing website UI, check [Storybook](website/README.md#component-workbench) for existing components and patterns. Start at **Welcome** and use the relevant comparisons and page examples to review changes in both themes at narrow and wide widths.
- For UI changes, inspect rendered behavior or at least run `cd website && pnpm build` or `pnpm typecheck` when practical.
- Keep accessibility, responsive states, loading states, empty/error states, and existing design language in mind.

## API Workers

- `api` uses Hono/Chanfana with Cloudflare Vite/Vitest tooling and a container-backed artifact builder; follow its local route/schema/test patterns.
- Do not deploy, upload, mutate R2/KV, or call production-like external services unless explicitly requested.
- Preserve response bodies, status codes, cache headers, redirects, ETags, CORS behavior, scheduled refresh behavior, and compatibility endpoints unless the task explicitly changes them.
- Treat secrets, `.dev.vars`, auth tokens, and worker bindings as sensitive. Do not print, commit, or hard-code them.
- Regenerate worker binding types only through verified scripts such as `wrangler types`, `pnpm typegen`, or `pnpm cf-typegen`.

## Font Packages and Generation

- Be careful with font metadata, package manifests, CSS generation, SCSS mixins, generated assets, and package README semantics.
- Before changing generation logic, inspect representative generated output and the relevant tests/snapshots.
- Regenerate artifacts only through verified repo scripts; do not hand-edit generated package output when a generator owns it.
- Preserve package naming, export paths, CSS URL behavior, `@font-face` output, variable axis behavior, license metadata, and publishing semantics unless the task explicitly changes them.
- The publishing utility uses package hashes and registry checks; treat it as release infrastructure, not general-purpose app code.

## Formatting, Linting, and Generated Files

- `biome.json` is the formatting/linting source of truth; use repo scripts instead of manually enforcing style.
- Biome intentionally excludes `coverage`, `__snapshots__`, `dist`, `build`, `worker-configuration.d.ts`, and `.react-router`.
- Ignored/local outputs include `.wrangler`, `.dev.vars`, `dist`, `api/dist`, `api/bin`, `*.tsbuildinfo`, `mise.local.toml`, root `AGENT.md`, and generated XML files.
- Do not weaken lint/format config unless explicitly requested.
- If generated files changed, explain which source command or source change caused them.

## Definition of Done

- The diff is minimal and scoped to the task.
- Relevant targeted tests/builds/lints were run for the changed area.
- Broader root checks were run for cross-workspace changes.
- Formatting/linting was run when source files changed.
- Generated output was regenerated only when required and through verified scripts.
- No unrelated dependencies, lockfile changes, generated files, publish/deploy changes, or environment changes were introduced.
- If validation was skipped, the final response explains why and names the next-best command.

## What To Avoid

- Do not run publish, deploy, version, upload, or release commands unless explicitly asked.
- Do not edit generated font/package output or generated worker types by hand.
- Do not make broad monorepo refactors for a narrow issue.
- Do not add dependencies to solve small local problems.
- Do not guess worker bindings, API behavior, package exports, or generated output semantics.
- Do not duplicate long README/setup instructions here; reference the source file instead.
