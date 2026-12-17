import { createShikiHighlighter } from 'fumadocs-core/highlight/shiki';
import { rehypeCodeFromHighlighter } from 'fumadocs-core/mdx-plugins/rehype-code.core';
import { defineConfig } from 'fumadocs-mdx/config';
import remarkSmartypants from 'remark-smartypants';
import { createHighlighter } from 'shiki';

import { fontsourceCodeTheme } from './app/components/code/theme.ts';

// Use the same Shiki theme and language labels as the interactive code blocks.
const highlight = () =>
	rehypeCodeFromHighlighter(
		({ transformers }) =>
			createShikiHighlighter(
				() => createHighlighter({ langs: [], themes: [fontsourceCodeTheme] }),
				{
					themes: { light: fontsourceCodeTheme, dark: fontsourceCodeTheme },
					fallbackLanguage: 'plaintext',
					transformers: [
						...transformers,
						{
							code(node) {
								this.addClassToHast(node, `language-${this.options.lang}`);
							},
						},
					],
				},
			),
		{ defaultLanguage: 'plaintext', tokens: 'html', icon: false },
	);

export default defineConfig({
	mdxOptions: {
		rehypeCodeOptions: false,
		rehypePlugins: (plugins) => [highlight, ...plugins],
		remarkPlugins: (plugins) => [...plugins, remarkSmartypants],
	},
});
