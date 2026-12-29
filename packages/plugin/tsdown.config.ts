import { defineConfig } from 'tsdown';

export default defineConfig({
	entry: ['src/postcss.ts', 'src/vite.ts'],
	target: 'node24',
	format: 'esm',
	// Node cannot load the private registry client's TypeScript from node_modules.
	deps: {
		alwaysBundle: [
			'@fontsource-utils/distribution/coverage',
			/^@fontsource-utils\/registry-client(?:\/|$)/,
		],
		onlyBundle: ['fastq', 'ky', 'reusify'],
	},
	// Catalog declarations and compressed pages are generated before bundling.
	clean: ['dist/*.mjs', 'dist/*.d.mts'],
	dts: true,
});
