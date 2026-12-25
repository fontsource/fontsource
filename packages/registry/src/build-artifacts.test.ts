import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import timers from 'node:timers/promises';

import {
	GetObjectCommand,
	HeadObjectCommand,
	PutObjectCommand,
	S3Client,
	S3ServiceException,
} from '@aws-sdk/client-s3';
import { createFontContext } from '@fontsource-utils/core';
import { inspectFont } from '@fontsource-utils/core/inspection';
import { expect, it, vi } from 'vitest';

import { packageMetadata } from '../../../api/tests/fixtures/publication.ts';
import { loadStaticFontFixture } from '../../core/tests/font-fixture.ts';
import * as identity from './artifacts/identity.ts';
import { automaticSubsets, planFamily } from './build/family.ts';
import { buildArtifacts, buildStats } from './build-artifacts.ts';
import { recursiveFixture } from './fixtures/recursive.ts';
import {
	RegistryFamilyDetailSchema,
	RegistrySubsetSchema,
} from './formats/views.ts';
import { fetchRegistryInput } from './registry-client.ts';
import { writeJson } from './shared.ts';

it('selects named definitions for new text families without v5 imports', () => {
	const family = {
		...packageMetadata,
		id: 'new-text',
		provider: 'fontsource',
		classifications: ['serif' as const],
		languages: ['si_Sinh', 'ml_Mlym', 'en_Latn'],
	};
	expect(automaticSubsets(family)).toEqual(
		new Set(['sinhala', 'malayalam', 'latin']),
	);
	expect([
		...automaticSubsets({
			...family,
			languages: ['ja_Jpan', 'ko_Kore', 'zh_Hans'],
		}),
	]).toEqual(['korean']);
	expect(automaticSubsets({ ...family, provider: 'google-icons' }).size).toBe(
		0,
	);
});

it.each([
	{ statuses: [500, 200], expected: 200 },
	{ statuses: [429, 502, 503, 500, 504], expected: 504 },
	{ statuses: [404], expected: 404 },
])('bounds registry retries for $statuses', async ({ statuses, expected }) => {
	vi.useFakeTimers();
	const request = vi.spyOn(globalThis, 'fetch');
	try {
		request.mockRejectedValue(new Error('unexpected retry'));
		for (const status of statuses) {
			request.mockResolvedValueOnce(
				new Response(null, {
					status,
					headers: status === 429 ? { 'Retry-After': '2' } : {},
				}),
			);
		}
		const url = new URL('https://example.com/family?revision=abc');
		const result = fetchRegistryInput(url);
		await vi.advanceTimersByTimeAsync(statuses[0] === 429 ? 1999 : 0);
		expect(request).toHaveBeenCalledTimes(1);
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

it.each(['https://api.fontsource.org', 'https://registry.npmjs.org'])(
	'pauses concurrent reads from %s but not other origins on 429',
	async (origin) => {
		vi.useFakeTimers({ now: 0 });
		// Vitest doesn't advance node:timers/promises.
		const sleep = vi
			.spyOn(timers, 'setTimeout')
			.mockImplementation(
				(ms) =>
					new Promise((resolve) => setTimeout(() => resolve(undefined), ms)),
			);
		const request = vi
			.spyOn(globalThis, 'fetch')
			.mockResolvedValueOnce(new Response(null, { status: 429 }))
			.mockResolvedValueOnce(
				new Response(null, { status: 429, headers: { 'Retry-After': '100' } }),
			)
			.mockImplementation(async () => new Response('ok'));
		try {
			const first = fetchRegistryInput(new URL(`${origin}/a`));
			// A concurrent 429 must extend the first request's five-second retry.
			const second = fetchRegistryInput(new URL(`${origin}/b`));
			await vi.advanceTimersByTimeAsync(0);
			const third = fetchRegistryInput(new URL(`${origin}/c`));
			await fetchRegistryInput(new URL('https://example.com/other'));
			await vi.advanceTimersByTimeAsync(99_999);
			expect(request).toHaveBeenCalledTimes(3);
			await vi.advanceTimersByTimeAsync(1);
			expect(
				(await Promise.all([first, second, third])).map((r) => r.status),
			).toEqual([200, 200, 200]);
			expect(request).toHaveBeenCalledTimes(6);
		} finally {
			sleep.mockRestore();
			request.mockRestore();
			vi.useRealTimers();
		}
	},
);

it('honors caller cancellation when applying the download deadline', async () => {
	const signal = AbortSignal.abort();
	await expect(
		fetchRegistryInput(new URL('data:text/plain,font'), { signal }),
	).rejects.toBe(signal.reason);
});

it('retries a stalled registry request', async () => {
	vi.useFakeTimers();
	const request = vi
		.spyOn(globalThis, 'fetch')
		.mockImplementationOnce(() => new Promise(() => {}))
		.mockResolvedValueOnce(new Response('ok'));
	try {
		const response = fetchRegistryInput(new URL('https://example.com/font'));
		await vi.advanceTimersByTimeAsync(31_000);
		expect(await (await response).text()).toBe('ok');
		expect(request).toHaveBeenCalledTimes(2);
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
	const sourcePath = join(inputs, 'abel/sources', sha256);
	const snapshot = {
		revision: 'a'.repeat(40),
		families: [family],
		subsets: { latin: { id: 'latin', ranges: [['41', '42']] } },
	};

	try {
		await mkdir(join(inputs, 'abel/sources'), { recursive: true });
		await writeFile(sourcePath, source);
		await writeJson(join(inputs, 'abel/snapshot.json'), snapshot);
		const shard = join(directory, 'shard-1.json');
		const stage = { revision: snapshot.revision, stage: shard };
		const repair = { revision: snapshot.revision, repair: true as const };
		// All retries use the same tooling. Run pnpm and fingerprint the bundles once.
		const tooling = await identity.processorIdentities();
		vi.spyOn(identity, 'processorIdentities').mockResolvedValue(tooling);
		const auto = {
			...snapshot,
			families: [
				{
					...family,
					languages: ['en_Latn'],
					provider: 'fontsource',
					distribution: { ...family.distribution, characters: { type: 'all' } },
				},
			],
		};
		const path = join(inputs, 'abel/snapshot.json');
		await writeJson(path, { ...auto, subsets: {} });
		await expect(buildArtifacts(['abel'], { inputs, out })).rejects.toThrow(
			'new --inputs directory',
		);
		await writeJson(path, auto);
		const [split] = await buildArtifacts(['abel'], { inputs, out });
		expect(split.manifest.faces.map((face) => face.subset)).toEqual([
			'latin',
			'extra',
		]);
		expect(split.manifest.entrypoints['latin.css']).toEqual([0]);
		expect(split.manifest.entrypoints['400.css']).toEqual([0, 1]);
		expect(split.manifest.entrypoints['full.css']).toBeUndefined();
		await writeJson(path, snapshot);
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
		await writeFile(join(prefix, first.files[0].path), 'stale');
		expect(await buildArtifacts(['abel'], { inputs, out })).toEqual([first]);
		expect(await readFile(join(prefix, first.files[0].path), 'utf8')).not.toBe(
			'stale',
		);
		await writeFile(sourcePath, 'changed');
		await expect(buildArtifacts(['abel'], { inputs, out })).rejects.toThrow(
			'source integrity mismatch',
		);
		vi.stubEnv('REGISTRY_R2_ENDPOINT', 'https://r2.test');
		vi.stubEnv('REGISTRY_R2_ACCESS_KEY_ID', 'test');
		vi.stubEnv('REGISTRY_R2_SECRET_ACCESS_KEY', 'test');
		let revision = snapshot.revision;
		let unavailableSubset = false;
		let readFailure: { key: string; status: number } | undefined;
		let downloads = 0;
		const timeout = new DOMException('Request timed out', 'TimeoutError');
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
			const url = new URL(input instanceof Request ? input.url : String(input));
			const headers = { 'X-Registry-Revision': revision };
			if (url.pathname.endsWith('/subsets/latin')) {
				if (unavailableSubset) {
					unavailableSubset = false;
					return new Response(null, {
						status: 503,
						headers: { 'Retry-After': '120' },
					});
				}
				return Response.json(snapshot.subsets.latin, { headers });
			}
			if (url.pathname.includes('/families/')) {
				const id = url.pathname.split('/').at(-1);
				return Response.json(
					{
						...family,
						id,
						family: revision === snapshot.revision ? family.family : 'New Abel',
					},
					{ headers },
				);
			}
			if (revision !== snapshot.revision) {
				downloads++;
			}
			return new Response(new Uint8Array(source));
		});
		const uploaded: string[] = [];
		const bodies = new Map<string, Uint8Array>();
		const objects = new Map<
			string,
			{ ContentLength: number; Metadata?: Record<string, string> }
		>();
		const catalog = JSON.stringify({ abel: first.artifact });
		const catalogHash = createHash('sha256').update(catalog).digest('hex');
		let interrupted = true;
		vi.spyOn(S3Client.prototype, 'send').mockImplementation(
			async (command: unknown) => {
				if (command instanceof GetObjectCommand) {
					const key = command.input.Key ?? '';
					if (readFailure?.key === key) {
						throw new S3ServiceException({
							name: 'R2 error',
							$fault: readFailure.status === 403 ? 'client' : 'server',
							$metadata: { httpStatusCode: readFailure.status, attempts: 10 },
						});
					}
					if (key === 'current.json') {
						return {
							Body: {
								transformToString: async () =>
									JSON.stringify({
										schemaVersion: 1,
										registryRevision: snapshot.revision,
									}),
							},
							ETag: 'live',
							Metadata: { artifacts: catalogHash },
						};
					}
					if (key === `snapshots/${snapshot.revision}/artifacts.json`) {
						return {
							Body: { transformToString: async () => catalog },
							Metadata: { sha256: catalogHash },
						};
					}
					return {
						Body: { transformToByteArray: async () => bodies.get(key) },
					};
				}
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
				expect(command.input.IfNoneMatch).toBe('*');
				if (interrupted && key.endsWith('.woff2')) {
					throw new Error('Upload interrupted');
				}
				if (!(command.input.Body instanceof Uint8Array)) {
					throw new Error('Expected bytes');
				}
				bodies.set(key, command.input.Body);
				objects.set(key, {
					ContentLength: command.input.Body.byteLength,
					Metadata: command.input.Metadata,
				});
				uploaded.push(key);
				return {};
			},
		);
		await expect(buildArtifacts(['abel'], stage)).rejects.toThrow(
			'Unable to upload prepared/abel/',
		);
		expect(uploaded.some((key) => key.endsWith('.json'))).toBe(false);
		interrupted = false;
		const stats = buildStats();
		await buildArtifacts(['abel'], stage, stats);
		expect(uploaded).not.toContain('prepared/abel/current.json');
		const marker = `prepared/abel/static/${first.artifact}/manifest.json`;
		expect(uploaded.at(-1)).toBe(marker);
		const staged = await readFile(shard, 'utf8');
		expect(JSON.parse(staged)).toEqual({ abel: first.artifact });
		await rm(shard);
		uploaded.length = 0;
		expect(await buildArtifacts(['abel'], stage, stats)).toEqual([]);
		expect(uploaded).toEqual([]);
		expect(await readFile(shard, 'utf8')).toBe(staged);
		await expect(buildArtifacts([], repair)).rejects.toThrow(
			'at least one family',
		);
		await expect(buildArtifacts(['absent'], repair)).rejects.toThrow(
			'live family IDs',
		);
		const font = first.files.find((file) => file.path.endsWith('.woff2'));
		if (!font) {
			throw new Error('Missing fixture font');
		}
		const key = `prepared/abel/static/${first.artifact}/${font.path}`;
		const original = bodies.get(key);
		if (!original) {
			throw new Error('Missing uploaded font');
		}
		family.family = 'Changed';
		await expect(buildArtifacts(['abel'], repair)).rejects.toThrow(
			'cannot repair a different live artifact',
		);
		expect(uploaded).toEqual([]);
		family.family = 'Abel';
		objects.delete(key);
		bodies.delete(key);
		await buildArtifacts(['abel'], repair);
		expect(uploaded).toEqual([key]);
		expect(bodies.get(key)).toEqual(original);
		expect(objects.has(marker)).toBe(true);
		revision = 'b'.repeat(40);
		const incremental = {
			base: snapshot.revision,
			revision,
			stage: join(directory, 'new-shard'),
		};
		bodies.set(key, Buffer.from('corrupt'));
		await expect(buildArtifacts(['abel'], incremental)).rejects.toThrow(
			'artifact integrity mismatch',
		);
		await expect(readFile(incremental.stage)).rejects.toMatchObject({
			code: 'ENOENT',
		});
		bodies.set(key, original);
		readFailure = { key, status: 403 };
		await expect(buildArtifacts(['abel'], incremental)).rejects.toThrow(
			`Unable to read ${key}`,
		);
		expect(downloads).toBe(0);
		readFailure = undefined;
		const [updated] = await buildArtifacts(['abel'], incremental, stats);
		expect(stats).toEqual({ compiled: 1, complete: 1, reused: 1, failed: 0 });
		expect(updated.artifact).not.toBe(first.artifact);
		expect(updated.files.find((file) => file.path === font.path)?.sha256).toBe(
			font.sha256,
		);
		expect(
			updated.files.find((file) => file.path === 'index.css')?.sha256,
		).not.toBe(first.files.find((file) => file.path === 'index.css')?.sha256);
		expect(downloads).toBe(0);
		const destination = `prepared/abel/static/${updated.artifact}`;
		const target = `${destination}/${font.path}`;
		for (const failedKey of [key, marker]) {
			objects.delete(`${destination}/manifest.json`);
			objects.delete(target);
			bodies.delete(target);
			await rm(incremental.stage);
			readFailure = { key: failedKey, status: 500 };
			const recovered = buildStats();
			const [rebuilt] = await buildArtifacts(['abel'], incremental, recovered);
			expect(rebuilt).toEqual(updated);
			expect(bodies.get(target)).toEqual(original);
			expect(uploaded.at(-1)).toBe(`${destination}/manifest.json`);
			expect(recovered.compiled).toBe(1);
			expect(JSON.parse(await readFile(incremental.stage, 'utf8'))).toEqual({
				abel: updated.artifact,
			});
		}
		expect(downloads).toBe(2);
		readFailure = undefined;
		revision = snapshot.revision;
		const [file] = first.files;
		objects.set(`prepared/abel/static/${first.artifact}/${file.path}`, {
			ContentLength: file.size,
			Metadata: { sha256: '0'.repeat(64) },
		});
		await expect(buildArtifacts(['abel'], repair)).rejects.toThrow(
			'Existing R2 object does not match',
		);
		// A conflicting immutable object holds back only its own family.
		objects.delete(marker);
		uploaded.length = 0;
		await expect(buildArtifacts(['abel', 'sibling'], stage)).rejects.toThrow(
			'Failed artifact families: abel',
		);
		expect(uploaded).not.toContain('prepared/abel/current.json');
		expect(uploaded).not.toContain('prepared/sibling/current.json');
		expect(uploaded.at(-1)).toMatch(
			/^prepared\/sibling\/static\/\w+\/manifest.json$/,
		);

		await rm(shard);
		unavailableSubset = true;
		await expect(buildArtifacts(['first', 'second'], stage)).rejects.toThrow(
			'Failed artifact families: first',
		);
		expect(uploaded.at(-1)).toMatch(
			/^prepared\/second\/static\/\w+\/manifest.json$/,
		);
		await expect(readFile(shard)).rejects.toMatchObject({ code: 'ENOENT' });
		const request = vi.mocked(fetch).mockClear().mockRejectedValue(timeout);
		await expect(
			buildArtifacts(['a', 'a', 'b', 'c', 'd', 'e', 'f'], stage, stats),
		).rejects.toThrow('Failed artifact families: a, b, c, d, e');
		expect(stats.failed).toBe(5);
		expect(request).toHaveBeenCalledTimes(5);
		await expect(readFile(shard)).rejects.toMatchObject({ code: 'ENOENT' });
	} finally {
		vi.restoreAllMocks();
		vi.unstubAllEnvs();
		await rm(directory, { recursive: true, force: true });
	}
});

it('omits remaining characters only for explicitly selected packages', () => {
	const { snapshot } = recursiveFixture();
	const family = RegistryFamilyDetailSchema.parse({
		...snapshot.families[0],
		provider: 'google',
	});
	const subsets = { latin: RegistrySubsetSchema.parse(snapshot.subsets.latin) };
	const kinds = ['static', 'variable'] as const;
	for (const omitExtra of [undefined, ['static'], ['variable'], [...kinds]]) {
		const current = RegistryFamilyDetailSchema.parse({
			...family,
			distribution: { ...family.distribution, omitExtra },
		});
		for (const kind of kinds) {
			const plan = planFamily(current, subsets, kind);
			expect(plan.includeRemainingCharacters).toBe(!omitExtra?.includes(kind));
		}
	}
	for (const omitExtra of [[], ['static', 'static'], ['variable'], ['both']]) {
		expect(
			RegistryFamilyDetailSchema.safeParse({
				...family,
				distribution: {
					...family.distribution,
					variable: undefined,
					omitExtra,
				},
			}).success,
		).toBe(false);
	}
});

it('invalidates only the affected compilation unless coverage or the engine changes', () => {
	const { snapshot } = recursiveFixture();
	const family = RegistryFamilyDetailSchema.parse(snapshot.families[0]);
	const subsets = { latin: RegistrySubsetSchema.parse(snapshot.subsets.latin) };
	const keys = (compiler = 'a') =>
		(['static', 'variable'] as const).map((kind) =>
			identity.compilationIdentity(compiler, planFamily(family, subsets, kind)),
		);
	const original = keys();
	const source = family.sources[0];
	if (source.type !== 'variable') {
		throw new Error('Expected variable fixture');
	}
	source.axes[0].max = 900;
	const changed = keys();
	expect(changed[0]).toBe(original[0]);
	expect(changed[1]).not.toBe(original[1]);
	subsets.latin.unicodeRange = 'U+0030-0038';
	const narrowed = keys();
	for (const i of [0, 1]) {
		expect(narrowed[i]).not.toBe(changed[i]);
		expect(keys('b')[i]).not.toBe(narrowed[i]);
	}
});

it('pins both package kinds to one identity and rejects an invalid second kind', async () => {
	const directory = await mkdtemp(
		join(tmpdir(), 'fontsource-family-artifacts-'),
	);
	const { source, sha256, snapshot } = recursiveFixture();
	const [family] = snapshot.families;
	const inputs = join(directory, 'inputs');
	const out = join(directory, 'out');
	const snapshotPath = join(inputs, 'recursive/snapshot.json');
	try {
		await mkdir(join(inputs, 'recursive/sources'), { recursive: true });
		await writeFile(join(inputs, 'recursive/sources', sha256), source);
		await writeJson(snapshotPath, snapshot);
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
		await writeJson(snapshotPath, snapshot);
		await expect(
			buildArtifacts(['recursive'], { inputs, out }),
		).rejects.toThrow();
		family.sources[0].axes[0].max = 1000;
		const { static: _removed, ...variableOnly } = family.distribution;
		await writeJson(snapshotPath, {
			...snapshot,
			families: [{ ...family, distribution: variableOnly }],
		});
		const [latest] = await buildArtifacts(['recursive'], { inputs, out });
		expect(latest.kind).toBe('variable');
		expect(latest.artifact).not.toBe(first[0].artifact);
	} finally {
		await rm(directory, { recursive: true, force: true });
	}
});
