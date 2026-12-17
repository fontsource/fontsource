import { defineConfig } from 'cf/config';

export default defineConfig({
	worker: {
		name: 'fontsource-storybook',
		compatibilityDate: '2026-12-01',
		previewUrls: true,
	},
});
