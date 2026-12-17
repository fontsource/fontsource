import { defineConfig } from 'tsdown';

export default defineConfig({
	entry: { cli: 'src/cli.ts' },
	format: 'esm',
	target: 'node22',
	// Maintainer-only transports must never enter the public CLI bundle.
	deps: { onlyBundle: ['commander', 'ky'] },
});
