import { build } from 'esbuild';

import { dependencies } from '../package.json';

await build({
	entryPoints: ['container/server.ts'],
	bundle: true,
	platform: 'node',
	format: 'esm',
	target: 'node24',
	// Bundle workspace-only registry formats, not the maintainer toolchain.
	external: Object.keys(dependencies),
	outfile: 'container/dist/server.mjs',
});
