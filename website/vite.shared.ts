import fs from 'node:fs';

import tailwindcss from '@tailwindcss/vite';
import browserslist from 'browserslist';
import { browserslistToTargets } from 'lightningcss';
import type { UserConfig } from 'vite';

const targets = browserslistToTargets(
	browserslist([
		'chrome >= 111',
		'edge >= 111',
		'firefox >= 114',
		'safari >= 16.4',
	]),
);

const customMedia = fs.readFileSync(
	new URL('./app/styles/_media.css', import.meta.url),
	'utf-8',
);

export default {
	css: {
		transformer: 'lightningcss',
		lightningcss: {
			targets,
			drafts: {
				customMedia: true,
			},
		},
	},
	plugins: [
		...tailwindcss(),
		{
			name: 'css-additional-data',
			enforce: 'pre',
			transform(code, id) {
				if (id.endsWith('.css') || id.endsWith('.css?inline')) {
					return `${customMedia}\n${code}`;
				}
				return undefined;
			},
		},
	],
	resolve: {
		tsconfigPaths: true,
		dedupe: ['react', 'react-dom'],
		mainFields: ['browser', 'module', 'main'],
		alias: {
			react: 'react',
			'react-dom': 'react-dom',
		},
	},
} satisfies UserConfig;
