import { defineConfig } from 'tsdown';

export default defineConfig({
	entry: ['src/postcss.ts', 'src/vite.ts'],
	target: 'node24',
	format: 'esm',
	deps: {
		onlyBundle: ['fastq', 'ky', 'reusify'],
	},
	// Catalog declarations and compressed pages are generated before bundling.
	clean: ['dist/*.mjs', 'dist/*.d.mts'],
	dts: true,
});
