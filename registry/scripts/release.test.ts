import { EventEmitter } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
	packageManifest,
	packageMetadata,
} from '../../api/tests/fixtures/publication.ts';
import { planRelease } from './release.ts';

const commands = vi.hoisted(() => ({
	build: async () => {},
}));
vi.mock('node:child_process', async (original) => {
	const actual = await original<typeof import('node:child_process')>();
	return {
		...actual,
		spawn: (command: string, args: string[], options: unknown) => {
			if (args[0]?.endsWith('/packages/cli/dist/cli.mjs')) {
				const child = new EventEmitter();
				queueMicrotask(async () => {
					try {
						await commands.build();
						child.emit('exit', 0);
					} catch (error) {
						child.emit('error', error);
					}
				});
				return child;
			}
			return actual.spawn(
				command,
				args,
				options as import('node:child_process').SpawnOptions,
			);
		},
	};
});

let root: string;
let repository: string;
let out: string;
const npmVersions = new Map<
	string,
	{ name: string; version: string; publishHash?: string }
>();
const writeJson = (path: string, value: unknown) =>
	writeFile(path, JSON.stringify(value));
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), 'release-proof-'));
	repository = join(root, 'font-files');
	out = join(root, 'release');
	await mkdir(join(repository, 'fonts/google/abel'), { recursive: true });
	await writeJson(join(repository, 'font-publish.json'), {
		packages: ['fonts/google'],
	});
	await writeJson(join(repository, 'fonts/google/abel/package.json'), {
		name: '@fontsource/abel',
		version: '5.2.0',
		publishHash: 'old',
	});
	npmVersions.clear();
	commands.build = async () => {
		const directory = join(out, 'packages/static/abel');
		await mkdir(join(directory, 'files'), { recursive: true });
		await writeJson(join(directory, 'package.json'), {
			name: '@fontsource/abel',
			version: '6.0.0',
		});
		await writeJson(join(directory, 'metadata.json'), {
			...packageMetadata,
			id: 'abel',
			provider: 'google',
		});
		await writeJson(join(directory, 'manifest.json'), packageManifest);
		await writeFile(join(directory, 'index.css'), '@font-face {}');
		await writeFile(
			join(directory, 'files/abel-latin-400-normal.woff2'),
			'web font bytes',
		);
	};
	vi.stubGlobal(
		'fetch',
		vi.fn(async (input: string | URL) => {
			const url = new URL(input);
			if (url.hostname === 'registry.npmjs.org') {
				const value = npmVersions.get(url.pathname);
				return value
					? new Response(JSON.stringify(value))
					: new Response('missing', { status: 404 });
			}
			throw new Error(`Unexpected URL ${url}`);
		}),
	);
});
afterEach(async () => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	await rm(root, { recursive: true, force: true });
});

it('plans v6 locally without publishing, uploading, or modifying the font-files baseline', async () => {
	const result = await planRelease(['abel'], { fontFiles: repository, out });
	expect(result).toMatchObject([
		{
			name: '@fontsource/abel',
			version: '6.0.0',
			changed: true,
			destination: 'fonts/google/abel',
		},
	]);
	expect(
		JSON.parse(
			await readFile(
				join(repository, 'fonts/google/abel/package.json'),
				'utf8',
			),
		).version,
	).toBe('5.2.0');
});

it('omits excluded npm names without excluding the sibling scope', async () => {
	await writeJson(join(repository, 'font-publish.json'), {
		packages: ['fonts/google'],
		exclude: ['@fontsource/abel'],
	});
	expect(await planRelease(['abel'], { fontFiles: repository, out })).toEqual(
		[],
	);
	await writeJson(join(repository, 'font-publish.json'), {
		packages: ['fonts/google'],
		exclude: ['@fontsource-variable/abel'],
	});
	out = join(root, 'second');
	expect(
		await planRelease(['abel'], { fontFiles: repository, out }),
	).toHaveLength(1);
});

it('keeps unchanged versions, patches updates and bumps the major for a removed CSS import', async () => {
	const first = await planRelease(['abel'], { fontFiles: repository, out });
	await writeJson(join(repository, 'fonts/google/abel/package.json'), {
		name: '@fontsource/abel',
		version: '6.2.3',
		publishHash: first[0].hash,
	});
	out = join(root, 'unchanged');
	const unchanged = await planRelease(['abel'], {
		fontFiles: repository,
		out,
	});
	expect(unchanged).toMatchObject([{ version: '6.2.3', changed: false }]);
	await writeJson(join(repository, 'fonts/google/abel/package.json'), {
		name: '@fontsource/abel',
		version: '6.2.3',
		publishHash: 'different previous output',
	});
	out = join(root, 'changed');
	const changed = await planRelease(['abel'], { fontFiles: repository, out });
	expect(changed).toMatchObject([{ version: '6.2.4', changed: true }]);

	await writeFile(
		join(repository, 'fonts/google/abel/latin.css'),
		'@font-face {}',
	);
	out = join(root, 'removed-import');
	const removed = await planRelease(['abel'], { fontFiles: repository, out });
	expect(removed).toMatchObject([{ version: '7.0.0', changed: true }]);
});

it.each([
	['5.2.0', '6.0.0', '6.0.1'],
	['6.0.0', '6.0.1', '6.0.2'],
])(
	'advances occupied versions after an unpromoted release from %s',
	async (baseline, occupied, expected) => {
		await writeJson(join(repository, 'fonts/google/abel/package.json'), {
			name: '@fontsource/abel',
			version: baseline,
			publishHash: 'old baseline',
		});
		npmVersions.set(`/@fontsource/abel/${occupied}`, {
			name: '@fontsource/abel',
			version: occupied,
			publishHash: 'different unpromoted bytes',
		});
		const result = await planRelease(['abel'], { fontFiles: repository, out });
		expect(result[0].version).toBe(expected);
	},
);

it('reuses an occupied candidate with the same content hash for exact publisher verification', async () => {
	const first = await planRelease(['abel'], { fontFiles: repository, out });
	out = join(root, 'retry');
	npmVersions.set('/@fontsource/abel/6.0.0', {
		name: '@fontsource/abel',
		version: '6.0.0',
		publishHash: first[0].hash,
	});
	const result = await planRelease(['abel'], { fontFiles: repository, out });
	expect(result[0]).toMatchObject({
		version: '6.0.0',
		changed: true,
		hash: first[0].hash,
	});
});
