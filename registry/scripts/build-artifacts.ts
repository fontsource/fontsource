import { createHash } from 'node:crypto';
import { glob, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { createFontContext, type FontContext } from '@fontsource-utils/core';
import { consola } from 'consola';

import {
	type PreparedArtifact,
	PreparedArtifactSchema,
	preparedArtifactPrefix,
	preparedArtifactUrl,
} from '../../api/shared/prepared-artifacts.ts';
import { RegistryFamiliesSchema } from '../../api/shared/registry.ts';
import { buildFamily } from './build/family.ts';
import { type BuildInputs, loadBuildSnapshot } from './build/inputs.ts';
import { compareStrings, sha256 } from './shared.ts';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const PROFILE = 'web-1';
const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

export interface ArtifactBuildOptions {
	inputs: string;
	out: string;
	registryUrl?: string;
	revision?: string;
	upload?: boolean;
	skipCurrent?: boolean;
}

// Include the actual processor and locked dependencies so a code-only update
// cannot accidentally reuse an older web build.
const processorIdentity = async () => {
	const processorFiles: string[] = [];
	for await (const path of glob('packages/core/dist/**/*.js', { cwd: ROOT })) {
		processorFiles.push(path);
	}
	if (!processorFiles.length) {
		throw new Error('Build @fontsource-utils/core before preparing artifacts');
	}
	const paths = [
		...processorFiles,
		'pnpm-lock.yaml',
		'api/shared/prepared-artifacts.ts',
		'api/shared/package-output.ts',
		'api/shared/registry.ts',
		'registry/scripts/build/family.ts',
		'registry/scripts/build-artifacts.ts',
		'registry/scripts/shared.ts',
	];
	const hash = createHash('sha256')
		.update(PROFILE)
		.update(process.versions.node);
	for (const path of paths.sort()) {
		hash.update(path).update(await readFile(join(ROOT, path)));
	}
	return hash.digest('hex');
};

const readManifest = async (path: string) => {
	try {
		return PreparedArtifactSchema.parse(
			JSON.parse(await readFile(path, 'utf8')),
		);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
			return undefined;
		}
		throw error;
	}
};

async function buildLocalOutput(
	context: FontContext,
	inputs: BuildInputs,
	kind: PreparedArtifact['kind'],
	artifact: string,
	directory: string,
) {
	const [family] = inputs.families;
	const { id } = family;
	consola.info(`[artifacts] Building ${id} ${kind}`);
	const result = await buildFamily(
		context,
		family,
		inputs,
		kind === 'variable',
	);
	const assets = [...result.fonts, ...result.css].sort((a, b) =>
		compareStrings(a.filename, b.filename),
	);
	const url = preparedArtifactUrl(id, kind, artifact);
	const manifest = PreparedArtifactSchema.parse({
		schemaVersion: 1,
		id,
		kind,
		artifact,
		profile: PROFILE,
		metadata: family,
		manifest: {
			schemaVersion: 1,
			family: family.family,
			sourceModified: family.sourceModified,
			faces: result.faces,
			entrypoints: result.entrypoints,
		},
		files: assets.map(({ filename, content }) => ({
			path: filename,
			size: Buffer.byteLength(content),
			sha256: sha256(content),
			url: `${url}/${filename}`,
		})),
	});
	for (const { filename, content } of assets) {
		const path = join(directory, filename);
		await mkdir(dirname(path), { recursive: true });
		await writeFile(path, content);
	}
	await writeFile(join(directory, 'manifest.json'), json(manifest));
	return manifest;
}

class FamilyArtifactError extends Error {}

export async function buildArtifacts(
	ids: string[],
	options: ArtifactBuildOptions,
): Promise<PreparedArtifact[]> {
	const registryUrl = options.registryUrl ?? 'https://api.fontsource.org';
	let revision = options.revision;
	if (!ids.length) {
		const url = new URL('/v1/registry/families', registryUrl);
		if (revision) {
			url.searchParams.set('revision', revision);
		}
		const response = await fetch(url);
		if (!response.ok) {
			throw new Error(`Registry families: ${response.status}`);
		}
		const resolved = response.headers.get('X-Registry-Revision');
		if (
			!resolved ||
			!/^[0-9a-f]{40}$/.test(resolved) ||
			(revision && resolved !== revision)
		) {
			throw new Error('Missing or mismatched registry revision');
		}
		revision = resolved;
		ids = RegistryFamiliesSchema.parse(await response.json()).map(
			(family) => family.id,
		);
	}
	const processor = await processorIdentity();
	const storage = options.upload ? await createUploader() : undefined;
	const upload = storage?.upload;
	const context = createFontContext();
	const completed: PreparedArtifact[] = [];
	const failed: string[] = [];
	try {
		for (const id of [...new Set(ids)].sort()) {
			try {
				const snapshot = await loadBuildSnapshot(
					[id],
					resolve(options.inputs, id),
					registryUrl,
					revision,
				);
				// Pin subsequent families to the first resolved snapshot too.
				revision ??= snapshot.revision;
				const family = snapshot.families[0];
				const artifact = sha256(
					JSON.stringify({ processor, family, subsets: snapshot.subsets }),
				);
				const pointer = `prepared/${id}/current.json`;
				const body = Buffer.from(json(artifact));
				if (options.skipCurrent && (await storage?.isCurrent(pointer, body))) {
					consola.info(`[artifacts] Already published ${id}`);
					continue;
				}
				const inputs = await snapshot.loadSources();
				for (const kind of ['static', 'variable'] as const) {
					if (!family.distribution[kind]) {
						continue;
					}
					const prefix = preparedArtifactPrefix(id, kind, artifact);
					const directory = resolve(options.out, prefix);
					const manifest =
						(await readManifest(join(directory, 'manifest.json'))) ??
						(await buildLocalOutput(
							context,
							inputs,
							kind,
							artifact,
							directory,
						).catch((cause) => {
							throw new FamilyArtifactError(
								`${id}: ${kind} build failed: ${cause}`,
								{ cause },
							);
						}));
					if (
						manifest.artifact !== artifact ||
						manifest.id !== id ||
						manifest.kind !== kind ||
						JSON.stringify(manifest.metadata) !== JSON.stringify(family)
					) {
						throw new FamilyArtifactError(`${id}: artifact identity mismatch`);
					}
					for (const file of manifest.files) {
						const bytes = await readFile(join(directory, file.path));
						if (
							bytes.byteLength !== file.size ||
							sha256(bytes) !== file.sha256
						) {
							throw new FamilyArtifactError(
								`${id}: artifact integrity mismatch for ${file.path}`,
							);
						}
						await upload?.(
							`${prefix}/${file.path}`,
							bytes,
							file.path.endsWith('.css')
								? 'text/css; charset=utf-8'
								: 'font/woff2',
						);
					}
					// Exact manifests can be read once this kind is complete; discovery
					// waits until every declared kind of the family is ready.
					await upload?.(
						`${prefix}/manifest.json`,
						Buffer.from(json(manifest)),
						'application/json',
					);
					completed.push(manifest);
					consola.success(
						`[artifacts] Ready ${id} ${kind}: ${manifest.files.length} files`,
					);
				}
				const path = resolve(options.out, pointer);
				await mkdir(dirname(path), { recursive: true });
				await writeFile(path, body);
				await upload?.(pointer, body, 'application/json', true);
			} catch (error) {
				if (!(error instanceof FamilyArtifactError) || ids.length === 1) {
					throw error;
				}
				consola.error(error);
				failed.push(id);
			}
		}
	} finally {
		context.destroy();
	}
	if (failed.length) {
		throw new Error(`Failed artifact families: ${failed.join(', ')}`);
	}
	return completed;
}

async function createUploader() {
	const { S3Client, HeadObjectCommand, PutObjectCommand, S3ServiceException } =
		await import('@aws-sdk/client-s3');
	const required = (name: string) => {
		const value = process.env[name];
		if (!value) {
			throw new Error(`Missing environment variable ${name}`);
		}
		return value;
	};
	const client = new S3Client({
		endpoint: required('R2_S3_ENDPOINT'),
		region: 'auto',
		credentials: {
			accessKeyId: required('R2_ACCESS_KEY_ID'),
			secretAccessKey: required('R2_SECRET_ACCESS_KEY'),
		},
		requestChecksumCalculation: 'WHEN_REQUIRED',
	});
	const head = async (key: string) => {
		try {
			return await client.send(
				new HeadObjectCommand({ Bucket: 'fontsource-artifacts', Key: key }),
			);
		} catch (error) {
			if (
				!(
					error instanceof S3ServiceException &&
					error.$metadata.httpStatusCode === 404
				)
			) {
				throw error;
			}
			return undefined;
		}
	};
	const upload = async (
		key: string,
		body: Uint8Array,
		contentType: string,
		mutable = false,
	) => {
		const target = { Bucket: 'fontsource-artifacts', Key: key };
		const checksum = sha256(body);
		const existing = !mutable && (await head(key));
		if (existing) {
			if (
				existing.ContentLength !== body.byteLength ||
				existing.Metadata?.sha256 !== checksum
			) {
				throw new FamilyArtifactError(
					`Existing artifact does not match ${key}`,
				);
			}
			return;
		}
		await client.send(
			new PutObjectCommand({
				...target,
				Body: body,
				ContentType: contentType,
				Metadata: { sha256: checksum },
				CacheControl: mutable
					? 'no-cache'
					: 'public, max-age=31536000, immutable',
			}),
		);
	};
	return {
		upload,
		async isCurrent(key: string, body: Uint8Array) {
			const current = await head(key);
			return (
				current?.ContentLength === body.byteLength &&
				current.Metadata?.sha256 === sha256(body)
			);
		},
	};
}

if (import.meta.main) {
	const { values, positionals } = parseArgs({
		allowPositionals: true,
		options: {
			inputs: { type: 'string' },
			out: { type: 'string' },
			'registry-url': { type: 'string' },
			revision: { type: 'string' },
			upload: { type: 'boolean', default: false },
			'skip-current': { type: 'boolean', default: false },
		},
	});
	if (!values.inputs || !values.out) {
		throw new Error('Specify --inputs and --out directories');
	}
	await buildArtifacts(positionals, {
		inputs: values.inputs,
		out: values.out,
		registryUrl: values['registry-url'],
		revision: values.revision,
		upload: values.upload,
		skipCurrent: values['skip-current'],
	});
}
