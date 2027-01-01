# Fontsource Website

The website is a React Router and Vite application deployed to Cloudflare Workers.

## Setup

Install the monorepo from its root with `pnpm install`, then run:

```sh
cd website
pnpm dev
```

Use `pnpm typecheck`, `pnpm test`, and `pnpm build` for local validation. Website commands build Core before consuming its package exports. When editing Core alongside the site, run `pnpm --filter @fontsource-utils/core dev` in another terminal to watch for changes.

## Newsletter signup

The archive works without credentials. Signup is for `https://fontsource.org`
only. Leave previews and local development unconfigured. Run
`pnpm test app/newsletter/signup.test.ts` for offline provider checks.

1. Create a dedicated Plunk newsletter project and verify its sending domain.
   Create a **transactional** confirmation template with a link to
   [the Fontsource confirmation page](https://github.com/useplunk/plunk/issues/689#issuecomment-8224349437):
   `https://fontsource.org/newsletter/confirm#{{id}}`. Set its sender, reply-to
   and subject in Plunk. Keep `{{subscribeUrl}}` until the page is deployed.
   Do not add a separate confirmation workflow or auto-subscribe contacts.
2. Create a managed Cloudflare Turnstile widget for `fontsource.org`. The
   website verifies the `newsletter` action and limits requests to five
   attempts per IP per minute per Cloudflare location.
3. Add these values as secrets on the **production website Worker** only.
   Keep them out of the repository and client builds.

   | Worker secret | Value |
   | --- | --- |
   | `TURNSTILE_SITE_KEY` | Public widget site key (the only value returned to the browser) |
   | `TURNSTILE_SECRET_KEY` | Matching widget secret |
   | `PLUNK_SECRET_KEY` | Project secret key with permission to send transactional emails and `contacts:write` |
   | `PLUNK_CONFIRMATION_TEMPLATE` | Confirmation template ID |

The website requests a [confirmation email](https://docs.useplunk.com/api-reference/public-api/sendEmail)
with tracking disabled and a 15-minute throttle per address and template.
Verify that tracking is off for the confirmation in your Plunk project. Plunk creates new
contacts unsubscribed and preserves existing consent until the reader confirms.
A successful request is not proof of delivery or subscription.

Opening the link does not subscribe the reader. **Confirm subscription** sends
the contact ID from the URL fragment to the Worker, which calls Plunk’s
[update contact API](https://docs.useplunk.com/api-reference/contacts/updateContact).
Treat the ID as private: links do not expire and can resubscribe a reader after
they opt out. Test with a dedicated mailbox before switching the template.

Publish custom HTML from the newsletter repository as **marketing campaigns**
in the same project with a separate API key. Include `{{unsubscribeUrl}}`,
review the draft and audience before sending, and send from Plunk. After publication, add the Markdown body to
`app/newsletter/` and import it with `?raw` in `issues.ts`. Prepend the issue
number, ISO date, title and body to `published`. The archive appears with the
first issue. Keep the original links in Markdown. The archive adds
`utm_source=fontsource-digest&utm_medium=referral` to external web links
without existing UTM tags. The website never sends campaigns.

## Local font pairings

Visit `/fonts/inter/pairings` in development. The family loader calls
`GET /v1/pairings/:id` through the generated client. To use a locally seeded
API instead, run `VITE_PAIRINGS_API=http://127.0.0.1:8787 pnpm dev` with that
Worker serving both the pairing snapshot and its pinned font files.
Production builds omit the family tab and page.

The response includes both uses of the current family, so changing roles
doesn't make another request. Display and handwriting families are headings
only. Symbols, notation and language-less families skip the tab.
An explicit Preview language, weight or style requests a new public selection.
Custom text stays in the browser: the page requests additional candidates and
checks their coverage locally. See **Features → Pairings** in Storybook.

See [Catalog Update](../registry/README.md) for preparation. Ranking and
editorial choices live in `packages/catalog/src/pairings/`, not in the website.

## Refresh preview text

The website uses a generated, server-only selection of [Google Fonts language
specimens](https://github.com/google/fonts/tree/main/lang) and the CC0 translations
of [The North Wind and the Sun](https://github.com/TakWolf/the-north-wind-and-the-sun/tree/81a72e1eae116aa541e90cda7387077d89b7fd51).
From the workspace root, run `mise run refresh-specimens /path/to/google-fonts /path/to/the-north-wind-and-the-sun`
with clean checkouts at the Google Fonts revision in `registry/data/upstreams.json`
and the fable revision pinned in the script. Review the generated text; don't edit
`app/generated/specimens.json` or use it to determine language support. Builds
and page loads don't contact either repository.

At build time, `scripts/preview-coverage.ts` compares catalog samples with the
characters shared by all sources of each family. Cards keep supported samples
and use a shorter passage or mapped glyphs when needed. Visitor text is never
rewritten. For fonts that need specific input (such as stenography chords or
Cistercian numerals), set `sampleText.short` in
`registry/data/family-overrides.json` and regenerate the registry.

## Component workbench

From `website/`, run `pnpm storybook` and open http://127.0.0.1:6016.
`pnpm build-storybook` builds a standalone catalog in `dist/storybook/`.

- Start at **Welcome** for foundations, side-by-side control comparisons and
  page examples. Use the toolbar to check both themes and the breakpoints in
  `app/styles/_media.css`.
- Use **Components** and **Patterns** to refine the implementation. Prefer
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

Use `--fs-target-size` for touch targets, `--fs-focus-ring` for keyboard outlines and `--fs-control-motion` for short control transitions. Use `--fs-control-compact` for the inside of compact controls, not as a touch minimum. Let Mantine handle keyboard and selection behavior. Use native details with DisclosureSummary when a section expands in place.

### Accessibility checks

- Open **Foundations → Accessibility**. Switch themes in **Contrast** to check the computed colors. Use `--fs-action` for interactive text, `--fs-action-fill` behind white text, and `--fs-accent` for decoration. Use `--fs-muted` for secondary text and `--fs-danger` for errors. Reserve `--fs-danger-fill` for destructive actions with white labels. Keep the message or state visible without color.
- In **Keyboard and Focus**, use Tab, Shift+Tab, arrows and Enter. Check the focus ring, selection and numeric value. Repeat on the affected page, including empty, failed and disabled states. Try reduced motion and forced colors.
- Compare **Touch Targets** with touch emulation enabled and disabled. Aim for 44 CSS px on touch; check smaller targets for spacing. Test at 320 px and 200% zoom without losing actions or text.
- Review the Accessibility panel on the story and its page. The contrast and keyboard stories include interaction checks; building the catalog alone does not run them. Check accessible names, live announcements and reading order with a screen reader as well.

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
config. Storybook uses `react-docgen` for component props. See
[the design guide](DESIGN.md) for visual decisions.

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
