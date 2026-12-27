import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		setupFiles: ['./tests/npm.ts'],
		coverage: { include: ['src/**/*.ts'] },
	},
});
