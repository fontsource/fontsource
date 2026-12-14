import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		coverage: {
			allowExternal: true,
			include: ['src/**/*.ts', '../packager/src/**/*.ts'],
		},
		clearMocks: true,
	},
});
