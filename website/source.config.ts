import { defineConfig } from 'fumadocs-mdx/config';
import remarkSmartypants from 'remark-smartypants';

import { fontsourceCodeTheme } from './app/components/code/theme.ts';

export default defineConfig({
	mdxOptions: {
		rehypeCodeOptions: {
			addLanguageClass: true,
			defaultLanguage: 'plaintext',
			fallbackLanguage: 'plaintext',
			langAlias: {
				txt: 'plaintext',
				text: 'plaintext',
				shell: 'sh',
			},
			themes: {
				light: fontsourceCodeTheme,
				dark: fontsourceCodeTheme,
			},
		},
		remarkPlugins: (plugins) => [...plugins, remarkSmartypants],
	},
});
