# Fontsource Website

The website is a React Router and Vite application deployed to Cloudflare Workers.

## Setup

Install the monorepo from its root with `pnpm install`, then run:

```sh
cd website
pnpm dev
```

Use `pnpm typecheck`, `pnpm test`, and `pnpm build` for local validation.

## Component workbench

From `website/`, run `pnpm storybook` and open http://127.0.0.1:6016.
`pnpm build-storybook` builds a standalone catalog in `dist/storybook/`.

- Start in **Comparisons** to see the same controls side by side. Use the
  toolbar to check both themes and the breakpoints in `app/styles/_media.css`.
- Use **Controls** and **Patterns** to refine the implementation. Prefer
  Mantine defaults and the semantic variables in `app/styles/global.css`.
  Promote a pattern into `app/design-system` when independent features share
  its behavior. The design system must not import a feature or route.
- Keep feature-specific choices, validation, state and effects in the feature.
  For example, a range field formats its value; the inspector decides which
  weights exist and the export panel decides which weight to save.
- Colocate `*.stories.tsx` with the component. Set up a sidebar prefix in
  `.storybook/main.ts` for new component directories. Keep cross-feature
  compositions and local fixtures in `stories/`. Include meaningful boundary
  states and reuse the actual component in comparisons rather than copying it.
  Keep one story per useful starting state. Use Controls for small variations
  and play functions only to reveal otherwise hidden UI, not to exercise clicks.
- **Pages** are UI compositions, not route tests. They use local fonts and
  examples, memory routing and isolated stores. File processing and downloads
  are inert. Clipboard actions still copy text. Check real routing and file
  handling in the website.

### Reviewing shared controls

Start with the relevant comparison, then open a real page using the control. Check the narrow and wide layouts in both themes. Tab through controls, check focus after a reset or retry, and use arrow keys on sliders and segmented fields.

- [Modes](http://127.0.0.1:6016/?path=/story/comparisons-selectors--modes): use segmented fields for settings, not navigation. Task tabs switch between Download files and Developer setup.
- [Actions](http://127.0.0.1:6016/?path=/story/comparisons-patterns--actions): check the accessible name of icon buttons and the success or failure message after copying. Markdown fetching stays with the docs page.
- [Typography](http://127.0.0.1:6016/?path=/story/comparisons-patterns--typography): compare editable and compact axes. Package precision takes priority over the uploaded-file fallback. Preview feature switches are not export inclusion settings.
- [Feedback](http://127.0.0.1:6016/?path=/story/comparisons-patterns--feedback-states): use status for ordinary updates and alert for blocking errors. Keep retries local to the failed task.

Use `--fs-target-size` for touch targets, `--fs-focus-ring` for keyboard outlines and `--fs-control-motion` for short control transitions. Let Mantine handle keyboard and selection behavior. Use native details with DisclosureSummary when a section expands in place.

### Where to make changes

| Area | Production owner | Local preview |
| --- | --- | --- |
| Sliders, options, search and OpenType switches | `app/design-system/` | [Sliders](http://127.0.0.1:6016/?path=/story/comparisons-sliders--all-sliders) and [selectors](http://127.0.0.1:6016/?path=/story/comparisons-selectors--export-settings) |
| Workbench | `app/features/font-tools/` | [Batch](http://127.0.0.1:6016/?path=/story/pages-fontworkbench--batch) and [completed export](http://127.0.0.1:6016/?path=/story/pages-fontworkbench--complete) |
| Catalog, results and cards | `app/features/discovery/` | [Browse](http://127.0.0.1:6016/?path=/story/pages-browse--grid) |
| Family preview, glyphs and installation | `app/components/font-page/` | [Inspector](http://127.0.0.1:6016/?path=/story/pages-fontfamily--preview) and [custom CSS](http://127.0.0.1:6016/?path=/story/features-font-family-installation--custom-css) |
| Selected fonts and delivery | `app/features/projects/` | [Developer setup](http://127.0.0.1:6016/?path=/story/pages-selectedfonts--setup) |

Keep route metadata and request handling in the routes. When several routes
render the same page, import it from the feature, not from another route.
For example, the homepage and taxonomy routes share `CatalogSearchPage`.

For Font Tools, change selection, linked text and result invalidation in
`useWorkbenchSession`. The app and local previews both render `WorkbenchView`.
Keep file processing and downloads in `useFontWorkbench`, not in the session
or the story. Fixtures supply starting data and stand in for external operations.
To check the boundary, remove one file in Batch or edit linked text in Complete:
the page should return to single-file controls or editable settings respectively.

Shared browser styles, fonts and aliases live in `app/styles/base.ts` and
`vite.shared.ts`. Keep Cloudflare and React Router build plugins in the app
config. Storybook uses `react-docgen` for component props. The
`@typescript/native` alias keeps `tsc` on TypeScript 7; update its version with
the workspace TypeScript pin. See [the design guide](DESIGN.md) for visual decisions.

### Storybook previews

Connect the GitHub repository to a separate Cloudflare Pages project named
`fontsource-storybook`. Use these settings for both production and previews:

- Root directory: repository root (leave blank)
- Build command: `pnpm build:storybook`
- Output directory: `website/dist/storybook`
- Build variables: `NODE_VERSION=26.15.0` and `PNPM_VERSION=12.29.0`, matching
  `mise.toml`. No website secrets or Worker bindings are needed.

Set `main` as the production branch and enable previews for all other branches.
Add `storybook.fontsource.org` under **Custom domains** for the production build.
For same-repository PRs, use the Pages check on GitHub to open the preview.
The branch alias updates on each successful build. Fork PRs do not get previews.

## Error tracking

Production builds report browser, React Router, hydration, and server errors to
the Fontsource PostHog project through `https://a.fontsource.org`. Browser analytics
remain cookieless; server reports do not attach request headers, bodies, or query
strings and do not create person profiles. Expected client errors such as 404s and
aborted server requests are excluded.

Set `POSTHOG_API_KEY` in the website's deployment **build** environment to a PostHog
personal API key (`phx_…`) with **Error tracking: Write** and **Organization: Read**
access for project `280021`. Create it in
[EU PostHog personal API key settings](https://eu.posthog.com/settings/user-api-keys).
The build uploads source maps for the browser, server, and font-processing workers to EU
PostHog and removes them afterward.
Do not expose this key through a `VITE_` variable or a Worker runtime binding.
Local and CI builds without the key skip uploading source maps.
