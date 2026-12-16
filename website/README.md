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

- Colocate `*.stories.tsx` with the component. Set up a sidebar prefix in
  `.storybook/main.ts` for new component directories. Keep cross-feature
  compositions and local fixtures in `stories/`. Include meaningful boundary
  states and reuse the actual component in comparisons rather than copying it.
  Keep one story per useful starting state. Use Controls for small variations
  and play functions only to reveal otherwise hidden UI, not to exercise clicks.

Shared browser styles, fonts and aliases live in `app/styles/base.ts` and
`vite.shared.ts`. Keep Cloudflare and React Router build plugins in the app
config. Storybook uses `react-docgen` for component props. The
`@typescript/native` alias keeps `tsc` on TypeScript 7; update its version with
the workspace TypeScript pin. See [the design guide](DESIGN.md) for visual decisions.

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
