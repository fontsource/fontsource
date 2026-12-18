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

const { table, englishFallback } = previewCoverage();

export default defineConfig({
	define: { __ENGLISH_FALLBACK__: englishFallback },
	environments: {
		ssr: { define: { __PREVIEW_COVERAGE__: table } },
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
		boneyardPlugin(),
	],
	optimizeDeps: {
		exclude: ['@fontsource-utils/core', '@glypht/core'],
		include: ['@glypht/web-worker'],
	},
	ssr: {
		target: 'webworker',
		noExternal: [/^(?!@fontsource-utils\/core).*$/],
		resolve: {
			conditions: ['worker', 'workerd', 'browser'],
		},
	},
});
