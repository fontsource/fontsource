import { defineConfig } from 'vitest/config';

export default defineConfig({
	resolve: { tsconfigPaths: true },
	define: {
		__PREVIEW_COVERAGE__: {},
		__DISCOVERY_LANGUAGES__: { families: [], groups: [] },
	},
	test: {
		coverage: {
			provider: 'v8',
			reportsDirectory: './coverage/node',
			include: ['app/**/*.{ts,tsx}'],
			exclude: ['app/generated/**', '**/*.test.{ts,tsx}', '**/*.stories.tsx'],
		},
	},
});
