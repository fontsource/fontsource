import { createShikiHighlighter } from 'fumadocs-core/highlight/shiki';
import { rehypeCodeFromHighlighter } from 'fumadocs-core/mdx-plugins/rehype-code.core';
import { defineConfig } from 'fumadocs-mdx/config';
import remarkSmartypants from 'remark-smartypants';
import { createHighlighter } from 'shiki';

import { fontsourceCodeTheme } from './app/components/code/theme.ts';
import { getPackageManagerCommands } from './app/utils/docs/packageManagers.ts';

// Use the same Shiki theme and language labels as the interactive code blocks.
const highlight = () =>
	rehypeCodeFromHighlighter(
		({ transformers }) =>
			createShikiHighlighter(
				() => createHighlighter({ langs: [], themes: [fontsourceCodeTheme] }),
				{
					theme: fontsourceCodeTheme.name,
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
		remarkPlugins: (plugins) => [
			...plugins,
			remarkSmartypants,
			// Feed static install commands through the same highlighter as fenced code.
			() => (tree) => {
				for (const node of tree.children) {
					if (
						node.type !== 'mdxJsxFlowElement' ||
						node.name !== 'PackageManagerCode' ||
						node.attributes.length !== 1 ||
						node.children.length !== 0
					) {
						continue;
					}
					const [attr] = node.attributes;
					if (attr.name === 'cmd' && typeof attr.value === 'string') {
						node.children = getPackageManagerCommands(attr.value).map(
							({ value, command }) => ({
								type: 'mdxJsxFlowElement',
								name: 'PackageManagerPanel',
								attributes: [{ type: 'mdxJsxAttribute', name: 'value', value }],
								children: [{ type: 'code', lang: 'sh', value: command }],
							}),
						);
					}
				}
			},
		],
	},
});
