import type { StorybookConfig } from '@storybook/react-vite';

export default {
	framework: {
		name: '@storybook/react-vite',
		options: { builder: { viteConfigPath: 'vite.shared.ts' } },
	},
	typescript: { reactDocgen: 'react-docgen' },
	stories: [
		'../stories/**/*.stories.tsx',
		{ directory: '../app/design-system', files: '**/*.stories.tsx' },
		{
			directory: '../app/components/font-page',
			files: '**/*.stories.tsx',
			titlePrefix: 'Features/Font Family',
		},
		{
			directory: '../app/features',
			files: '**/*.stories.tsx',
			titlePrefix: 'Features',
		},
	],
	addons: [
		'@storybook/addon-docs',
		'@storybook/addon-a11y',
		'@storybook/addon-mcp',
	],
} satisfies StorybookConfig;
