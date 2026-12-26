import { defineConfig } from 'tsdown';

export default defineConfig({
	entry: ['src/check-release.ts', 'src/publish.ts', 'src/confirm.ts'],
	target: 'node26',
	format: 'esm',
	fixedExtension: true,
	deps: { alwaysBundle: [/.*/], onlyBundle: false },
});
