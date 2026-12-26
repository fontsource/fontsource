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

- Core package: `cd packages/core && pnpm typecheck`, `pnpm test:unit`, or `pnpm test:integration`.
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

- Keep the testing pipeline lightweight. Choose the cheapest test that reliably detects the failure; weigh CI runtime, flakiness, brittleness, and maintenance against the protection gained.
- Favor small input/output unit tests and externally meaningful output contracts: API responses, headers, generated CSS, fonts, and archives. Do not add frontend interaction, reactive-store, internal orchestration, or cache-mechanics tests by default. Zero new tests is valid; prefer extending existing output coverage over testing each internal layer.
- Prefer real functions, stores, local font/archive fixtures, and runtime bindings. Mock external, expensive, nondeterministic, or controlled-failure boundaries. Never reimplement production algorithms or state machines in test doubles.
- Assert observable results. Assert calls, order, or counts only when they protect a meaningful protocol, cost, retry, or side-effect contract. Do not calculate expected results with the same production helper being tested.
- Prefer small, readable snapshots for stable CSS, JSON, and artifact manifests. Review snapshot changes; normalize only genuinely unstable values. Keep explicit assertions for security, conditional requests, and public failure responses.
- Delete redundant tests and incidental implementation assertions while preserving meaningful public API, generated-output, security, and compatibility protection. Do not add tests merely to raise coverage percentages.
- Run Worker tests through `@cloudflare/vitest-plugin` with local KV/R2/D1 bindings; use Istanbul coverage. Run container tests in the Node configuration with V8 coverage. Keep Vitest and provider versions compatible with their runtime plugins.
- Keep the website suite in Node. Adding browser or end-to-end infrastructure requires a concrete, agreed output gap; distinct UI state coverage alone does not justify it. Accept reduced internal coverage rather than rebuilding removed tests at another layer.
- Tests must run independently. Reset modified storage and network handlers between scenarios; Cloudflare storage isolation is per file. Prefer controlled promises over sleeps and polling loops.
- Reuse small fixtures and setup helpers where actual consumers share the same contract. Keep fixture data independent of runtime setup; avoid a generic test framework or production seams introduced solely for tests.
- Keep tests near the owning feature. Start with targeted checks; use broader root checks for cross-workspace changes. Coverage reports should include unimported owned source files and exclude generated code and test infrastructure.
- If local validation cannot run, explain why and give the next-best command.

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
