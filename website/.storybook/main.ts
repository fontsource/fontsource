import type { StorybookConfig } from '@storybook/react-vite';

export default {
	framework: {
		name: '@storybook/react-vite',
		options: { builder: { viteConfigPath: 'vite.shared.ts' } },
	},
	features: {
		sidebarOnboardingChecklist: false,
		menuOnboardingChecklist: false,
	},
	typescript: { reactDocgen: 'react-docgen' },
	storySorts: [
		{
			method: 'alphabetical',
			order: [
				'Welcome',
				'Foundations',
				['Design tokens', 'Icons', 'Accessibility'],
				'Components',
				[
					'Actions',
					'Inputs',
					['Compare sliders'],
					'Selection',
					['Compare selectors'],
					'Disclosure',
				],
				'Patterns',
				'Features',
				'Pages',
			],
		},
	],
	stories: [
		'../stories/**/*.stories.tsx',
		{
			directory: '../app/design-system/controls',
			files: '**/*.stories.tsx',
			titlePrefix: 'Components',
		},
		{
			directory: '../app/design-system/patterns',
			files: '**/*.stories.tsx',
			titlePrefix: 'Patterns',
		},
		{
			directory: '../app/components/font-page',
			titlePrefix: 'Features/Font family',
			files: '**/*.stories.tsx',
		},
		{
			directory: '../app/features',
			titlePrefix: 'Features',
			files: '**/*.stories.tsx',
		},
	],
	addons: [
		'@storybook/addon-docs',
		'@storybook/addon-a11y',
		'@storybook/addon-mcp',
	],
} satisfies StorybookConfig;
