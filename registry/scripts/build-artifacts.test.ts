import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
	HeadObjectCommand,
	PutObjectCommand,
	S3Client,
	S3ServiceException,
} from '@aws-sdk/client-s3';
import { createFontContext, inspectFont } from '@fontsource-utils/core';
import { expect, it, vi } from 'vitest';

import { packageMetadata } from '../../api/tests/fixtures/publication.ts';
import {
	loadStaticFontFixture,
	loadVariableFontFixture,
} from '../../packages/core/tests/font-fixture.ts';
import { buildArtifacts } from './build-artifacts.ts';
import { fetchRegistryInput } from './registry-client.ts';

it.each([
	{ statuses: [500, 200], expected: 200 },
	{ statuses: [502, 503, 504], expected: 504 },
	{ statuses: [404], expected: 404 },
])('bounds registry retries for $statuses', async ({ statuses, expected }) => {
	vi.useFakeTimers();
	const request = vi.spyOn(globalThis, 'fetch');
	try {
		request.mockRejectedValue(new Error('unexpected retry'));
		for (const status of statuses) {
			request.mockResolvedValueOnce(new Response(null, { status }));
		}
		const url = new URL('https://example.com/family?revision=abc');
		const result = fetchRegistryInput(url);
		await vi.runAllTimersAsync();
		expect((await result).status).toBe(expected);
		expect(request.mock.calls.map(([input]) => new Request(input).url)).toEqual(
			statuses.map(() => url.href),
		);
	} finally {
		request.mockRestore();
		vi.useRealTimers();
	}
});

it('builds verified web artifacts offline, reuses them, and rejects corrupted cached bytes', async () => {
	const directory = await mkdtemp(join(tmpdir(), 'fontsource-artifacts-'));
	const source = loadStaticFontFixture();
	const sha256 = createHash('sha256').update(source).digest('hex');
	const family = {
		...packageMetadata,
		id: 'abel',
		family: 'Abel',
		previewSource: sha256,
		sources: [
			{ ...packageMetadata.sources[0], sha256, size: source.byteLength },
		],
		distribution: {
			static: [{ weight: 400, style: 'normal', source: sha256 }],
			characters: {
				type: 'subsets',
				defaultSubset: 'latin',
				subsets: [{ id: 'latin', definition: 'latin' }],
			},
		},
	};
	const inputs = join(directory, 'inputs');
	const out = join(directory, 'out');
	try {
		await mkdir(join(inputs, 'abel/sources'), { recursive: true });
		await writeFile(join(inputs, 'abel/sources', sha256), source);
		await writeFile(
			join(inputs, 'abel/snapshot.json'),
			JSON.stringify({
				revision: 'a'.repeat(40),
				families: [family],
				subsets: { latin: { id: 'latin', ranges: [['41', '42']] } },
			}),
		);
		const [first] = await buildArtifacts(['abel'], { inputs, out });
		expect(first.files.some((file) => file.path.endsWith('.woff2'))).toBe(true);
		expect(first.manifest.faces).toMatchObject([
			{ weight: 400, style: 'normal', unicodeRange: 'U+41-42' },
		]);
		const prefix = join(out, `prepared/abel/static/${first.artifact}`);
		for (const file of first.files) {
			const bytes = await readFile(join(prefix, file.path));
			expect(bytes.byteLength).toBe(file.size);
			expect(createHash('sha256').update(bytes).digest('hex')).toBe(
				file.sha256,
			);
		}
		expect(await buildArtifacts(['abel'], { inputs, out })).toEqual([first]);
		expect(
			await buildArtifacts(['abel'], {
				inputs,
				out: join(directory, 'rebuild'),
			}),
		).toEqual([first]);
		vi.stubEnv('R2_S3_ENDPOINT', 'https://r2.test');
		vi.stubEnv('R2_ACCESS_KEY_ID', 'test');
		vi.stubEnv('R2_SECRET_ACCESS_KEY', 'test');
		const uploaded: string[] = [];
		const objects = new Map<
			string,
			{ ContentLength: number; Metadata?: Record<string, string> }
		>();
		let interrupted = true;
		vi.spyOn(S3Client.prototype, 'send').mockImplementation(
			async (command: unknown) => {
				if (command instanceof HeadObjectCommand) {
					const object = objects.get(command.input.Key ?? '');
					if (object) {
						return object;
					}
					throw new S3ServiceException({
						name: 'NotFound',
						$fault: 'client',
						$metadata: { httpStatusCode: 404 },
					});
				}
				if (!(command instanceof PutObjectCommand)) {
					throw new Error('Unexpected storage operation');
				}
				const key = command.input.Key ?? '';
				if (interrupted && key.endsWith('.woff2')) {
					throw new Error('Upload interrupted');
				}
				if (!(command.input.Body instanceof Uint8Array)) {
					throw new Error('Expected bytes');
				}
				objects.set(key, {
					ContentLength: command.input.Body.byteLength,
					Metadata: command.input.Metadata,
				});
				uploaded.push(key);
				return {};
			},
		);
		await expect(
			buildArtifacts(['abel'], {
				inputs,
				out,
				upload: true,
				skipCurrent: true,
			}),
		).rejects.toThrow('Upload interrupted');
		expect(uploaded.some((key) => key.endsWith('.json'))).toBe(false);
		interrupted = false;
		await buildArtifacts(['abel'], { inputs, out, upload: true });
		expect(uploaded.slice(-2)).toEqual([
			`prepared/abel/static/${first.artifact}/manifest.json`,
			'prepared/abel/current.json',
		]);
		uploaded.length = 0;
		// A published family needs neither source bytes nor a local output directory.
		const sourcePath = join(inputs, 'abel/sources', sha256);
		await rm(sourcePath);
		const fresh = join(directory, 'fresh');
		expect(
			await buildArtifacts(['abel'], {
				inputs,
				out: fresh,
				upload: true,
				skipCurrent: true,
			}),
		).toEqual([]);
		expect(uploaded).toEqual([]);
		expect(
			await readFile(join(fresh, 'prepared/abel/current.json')).catch(
				(err: NodeJS.ErrnoException) => err.code,
			),
		).toBe('ENOENT');
		await writeFile(sourcePath, source);
		objects.delete('prepared/abel/current.json');
		await buildArtifacts(['abel'], {
			inputs,
			out,
			upload: true,
			skipCurrent: true,
		});
		expect(uploaded).toEqual(['prepared/abel/current.json']);
		const [file] = first.files;
		objects.set(`prepared/abel/static/${first.artifact}/${file.path}`, {
			ContentLength: file.size,
			Metadata: { sha256: '0'.repeat(64) },
		});
		await expect(
			buildArtifacts(['abel'], { inputs, out, upload: true }),
		).rejects.toThrow('Existing artifact does not match');
		// A conflicting immutable object holds back only its own family.
		await mkdir(join(inputs, 'sibling/sources'), { recursive: true });
		await writeFile(join(inputs, 'sibling/sources', sha256), source);
		await writeFile(
			join(inputs, 'sibling/snapshot.json'),
			JSON.stringify({
				revision: 'a'.repeat(40),
				families: [{ ...family, id: 'sibling' }],
				subsets: { latin: { id: 'latin', ranges: [['41', '42']] } },
			}),
		);
		uploaded.length = 0;
		await expect(
			buildArtifacts(['abel', 'sibling'], { inputs, out, upload: true }),
		).rejects.toThrow('Failed artifact families: abel');
		expect(uploaded).not.toContain('prepared/abel/current.json');
		expect(uploaded).toContain('prepared/sibling/current.json');
		await writeFile(join(prefix, first.files[0].path), 'corrupt');
		await expect(buildArtifacts(['abel'], { inputs, out })).rejects.toThrow(
			'artifact integrity mismatch',
		);
	} finally {
		vi.restoreAllMocks();
		vi.unstubAllEnvs();
		await rm(directory, { recursive: true, force: true });
	}
});

it('pins both package kinds to one identity and retains discovery if the second kind fails', async () => {
	const directory = await mkdtemp(
		join(tmpdir(), 'fontsource-family-artifacts-'),
	);
	const source = loadVariableFontFixture();
	const sha256 = createHash('sha256').update(source).digest('hex');
	const family = {
		...packageMetadata,
		id: 'recursive',
		family: 'Recursive',
		previewSource: sha256,
		sources: [
			{
				...packageMetadata.sources[0],
				sha256,
				size: source.byteLength,
				type: 'variable',
				weight: { min: 300, max: 1000, default: 300 },
				axes: [{ tag: 'wght', min: 300, max: 1000, default: 300 }],
			},
		],
		distribution: {
			static: [{ weight: 400, style: 'normal', source: sha256 }],
			variable: [{ axisKey: 'wght', style: 'normal', source: sha256 }],
			characters: {
				type: 'subsets',
				defaultSubset: 'latin',
				subsets: [{ id: 'latin', definition: 'latin' }],
			},
		},
	};
	const inputs = join(directory, 'inputs');
	const out = join(directory, 'out');
	const snapshot = () =>
		JSON.stringify({
			revision: 'a'.repeat(40),
			families: [family],
			subsets: { latin: { id: 'latin', ranges: [['30', '39']] } },
		});
	try {
		await mkdir(join(inputs, 'recursive/sources'), { recursive: true });
		await writeFile(join(inputs, 'recursive/sources', sha256), source);
		await writeFile(join(inputs, 'recursive/snapshot.json'), snapshot());
		const first = await buildArtifacts(['recursive'], { inputs, out });
		expect(first.map((item) => item.kind)).toEqual(['static', 'variable']);
		expect(first[0].artifact).toBe(first[1].artifact);
		const digits = await readFile(
			join(
				out,
				'prepared/recursive/static',
				first[0].artifact,
				'files/recursive-latin-400-normal.woff2',
			),
		);
		const context = createFontContext();
		try {
			expect((await inspectFont(context, digits)).features.gsub).toContain(
				'pnum',
			);
		} finally {
			context.destroy();
		}
		family.sources[0].axes[0].max = 2000;
		await writeFile(join(inputs, 'recursive/snapshot.json'), snapshot());
		await expect(
			buildArtifacts(['recursive'], { inputs, out }),
		).rejects.toThrow();
		const pointer = join(out, 'prepared/recursive/current.json');
		expect(JSON.parse(await readFile(pointer, 'utf8'))).toBe(first[0].artifact);
		family.sources[0].axes[0].max = 1000;
		const { static: _removed, ...variableOnly } = family.distribution;
		const next = JSON.parse(snapshot());
		next.families[0].distribution = variableOnly;
		await writeFile(
			join(inputs, 'recursive/snapshot.json'),
			JSON.stringify(next),
		);
		const [latest] = await buildArtifacts(['recursive'], { inputs, out });
		expect(latest.kind).toBe('variable');
		expect(JSON.parse(await readFile(pointer, 'utf8'))).toBe(latest.artifact);
		expect(latest.artifact).not.toBe(first[0].artifact);
	} finally {
		await rm(directory, { recursive: true, force: true });
	}
});
