import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
	copyFileSync,
	mkdirSync,
	mkdtempDisposableSync,
	symlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import manifest from '../package.json' with { type: 'json' };

// Resolve only the packed entrypoints and declared runtime dependencies.
using consumer = mkdtempDisposableSync(join(tmpdir(), 'fontsource-consumer-'));
const modules = join(consumer.path, 'node_modules');
const root = join(modules, '@fontsource-utils/core');
const archive = join(consumer.path, 'core.tgz');
mkdirSync(root, { recursive: true });
execFileSync('pnpm', ['pack', '--out', archive], { stdio: 'inherit' });
execFileSync('tar', ['-xzf', archive, '--strip-components=1', '-C', root]);
const { default: packed } = await import(
	pathToFileURL(join(root, 'package.json')).href,
	{ with: { type: 'json' } }
);
assert.equal(packed.name, '@fontsource-utils/core');
assert.deepEqual(
	Object.keys(packed.dependencies).sort(),
	Object.keys(manifest.dependencies).sort(),
);
for (const name of Object.keys(packed.dependencies)) {
	const target = join(modules, name);
	mkdirSync(dirname(target), { recursive: true });
	symlinkSync(resolve('node_modules', name), target, 'junction');
}
copyFileSync('scripts/consumer.mts', join(consumer.path, 'consumer.mts'));
const options = { cwd: consumer.path, stdio: 'inherit' };
for (const mode of ['nodenext', 'preserve']) {
	execFileSync(
		'tsc',
		[
			'--strict',
			'--noUncheckedIndexedAccess',
			'--exactOptionalPropertyTypes',
			'--module',
			mode,
			'--noEmit',
			'consumer.mts',
		],
		options,
	);
}
execFileSync(process.execPath, ['consumer.mts'], options);
