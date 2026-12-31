import { cloudflare } from '@cloudflare/vite-plugin';
import { reactRouter } from '@react-router/dev/vite';
import babel from '@rolldown/plugin-babel';
import { reactCompilerPreset } from '@vitejs/plugin-react';
import { boneyardPlugin } from 'boneyard-js/vite';
import mdx from 'fumadocs-mdx/vite';
import { defineConfig } from 'vite';

import { previewCoverage } from './scripts/preview-coverage.ts';
import * as MdxConfig from './source.config.ts';
import shared from './vite.shared.ts';

const { table, previews, replacements, coverage, languageNames } =
	previewCoverage();

export default defineConfig({
	define: { __CATALOG_PREVIEWS__: previews, __RETIRED_SEARCH__: replacements },
	environments: {
		client: {
			build: {
				rolldownOptions: {
					output: {
						codeSplitting: {
							// Coalesce the imports already required on every page, without pulling in route-only UI.
							groups: [{ name: 'shell', test: /\/app\/root\.tsx$/ }],
						},
					},
				},
			},
		},
		ssr: {
			define: {
				__PREVIEW_COVERAGE__: table,
				__DISCOVERY_LANGUAGES__: coverage,
				__DISCOVERY_NAMES__: languageNames,
			},
		},
	},
	build: {
		cssMinify: 'lightningcss',
		minify: true,
		sourcemap: process.env.POSTHOG_API_KEY ? 'hidden' : false,
	},
	worker: {
		format: 'es',
		plugins: () => [],
	},
	...shared,
	plugins: [
		...shared.plugins,
		cloudflare({
			viteEnvironment: { name: 'ssr' },
			remoteBindings: false,
		}),
		mdx(MdxConfig),
		babel({
			presets: [reactCompilerPreset()],
		}),
		reactRouter(),
		process.env.BONEYARD_CAPTURE !== '0' && boneyardPlugin(),
	],
	optimizeDeps: {
		exclude: ['@fontsource-utils/core', '@glypht/core'],
		include: [
			'@glypht/bundler-utils',
			'@fontsource-utils/core > @glypht/core > @glypht/web-worker',
		],
		// Scan the app shell, workbench and Boneyard's startup pages together.
		// A late dependency reload discards files opened in the workbench.
		entries: [
			'app/entry.client.tsx',
			'app/root.tsx',
			'app/features/discovery/CatalogSearchPage.tsx',
			'app/features/font-tools/FontWorkbench.tsx',
			'app/components/code/Code.tsx',
		],
	},
	ssr: {
		target: 'webworker',
		noExternal: [/^(?!@fontsource-utils\/core).*$/],
		resolve: {
			conditions: ['worker', 'workerd', 'browser'],
		},
	},
});
