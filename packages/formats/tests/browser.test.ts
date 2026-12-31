import assert from 'node:assert/strict';
import { test as it } from 'node:test';

import { build } from 'esbuild';

import manifest from '../package.json' with { type: 'json' };

it('bundles browser contracts without Node built-ins or polyfills', async () => {
	// Only content hashing and view bucketing require Node crypto.
	const entryPoints = Object.keys(manifest.exports)
		.filter((path) => path !== './content' && path !== './view-index')
		.map((path) => manifest.name + path.slice(1));
	const { warnings } = await build({
		entryPoints,
		bundle: true,
		format: 'esm',
		platform: 'browser',
		outdir: 'dist',
		write: false,
	});
	assert.deepEqual(warnings, []);
});

it('keeps package naming inside the file hashed by the renderer', async () => {
	const { metafile } = await build({
		entryPoints: [manifest.exports['./package-name']],
		packages: 'external',
		bundle: true,
		format: 'esm',
		platform: 'browser',
		write: false,
		metafile: true,
	});
	assert.deepEqual(
		Object.values(metafile.inputs).flatMap((input) => input.imports),
		[],
	);
});
