import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFile, glob, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { createFontContext, type FontContext } from '@fontsource-utils/core';
import { consola } from 'consola';
import fastq from 'fastq';
import { z } from 'zod';

import {
	type PreparedArtifact,
	PreparedArtifactIdSchema,
	PreparedArtifactSchema,
	preparedArtifactPrefix,
} from '../../api/shared/prepared-artifacts.ts';
import { IdSchema, RegistryFamiliesSchema } from '../views.ts';
import { type BuildInputs, loadBuildSnapshot } from './build/inputs.ts';
import {
	artifactJson,
	buildPreparedOutput,
	PROFILE,
} from './build/prepared-output.ts';
import { sha256 } from './content.ts';
import { fetchFamilyCatalog } from './plan-web-artifacts.ts';
import { readJson } from './shared.ts';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

export interface ArtifactBuildOptions {
	inputs: string;
	out: string;
	registryUrl?: string;
	revision?: string;
	upload?: boolean;
	skipCurrent?: boolean;
	stage?: string;
}

// The parsed family and subsets are keyed separately. Hash the generators and
// manifest serializers, not registry validators or the upload/skip workflow.
const processorIdentity = async () => {
	const processorFiles: string[] = [];
	for await (const path of glob('packages/core/dist/**/*.js', { cwd: ROOT })) {
		processorFiles.push(path);
	}
	if (!processorFiles.length) {
		throw new Error('Build @fontsource-utils/core before preparing artifacts');
	}
	const paths = [
		...processorFiles.sort(),
		'api/shared/prepared-artifacts.ts',
		'api/shared/package-output.ts',
		'registry/scripts/build/family.ts',
		'registry/scripts/build/prepared-output.ts',
		'registry/scripts/content.ts',
	];

	// Resolve only the processor's runtime dependency tree. Store paths vary
	// between runners, and website or tooling upgrades must not rebuild fonts.
	const [core] = JSON.parse(
		execFileSync(
			'pnpm',
			['list', '--prod', '--depth', 'Infinity', '--lockfile-only', '--json'],
			{
				cwd: join(ROOT, 'packages/core'),
				encoding: 'utf8',
			},
		),
	);

	const hash = createHash('sha256')
		.update(
			JSON.stringify(core.dependencies, (key, value) =>
				key === 'path' ? undefined : value,
			),
		)
		.update(PROFILE)
		.update(process.versions.node);
	for (const path of paths) {
		hash.update(sha256(await readFile(join(ROOT, path))));
	}
	return hash.digest('hex');
};

const readManifest = async (path: string) => {
	try {
		return PreparedArtifactSchema.parse(await readJson(path));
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
	consola.info(`[artifacts] Building ${inputs.families[0].id} ${kind}`);
	const { assets, manifest } = await buildPreparedOutput(
		context,
		inputs,
		kind,
		artifact,
	);
	for (const { filename, content } of assets) {
		const path = join(directory, filename);
		await mkdir(dirname(path), { recursive: true });
		await writeFile(path, content);
	}
	await writeFile(join(directory, 'manifest.json'), artifactJson(manifest));
	return manifest;
}

class FamilyArtifactError extends Error {}

async function prepareFamily(
	context: FontContext,
	inputs: BuildInputs,
	artifact: string,
	out: string,
	upload?: Awaited<ReturnType<typeof createUploader>>['upload'],
) {
	const [family] = inputs.families;
	const { id } = family;
	const completed: PreparedArtifact[] = [];

	for (const kind of ['static', 'variable'] as const) {
		if (!family.distribution[kind]) {
			continue;
		}

		const prefix = preparedArtifactPrefix(id, kind, artifact);
		const directory = resolve(out, prefix);
		let manifest = await readManifest(join(directory, 'manifest.json'));
		if (!manifest) {
			try {
				manifest = await buildLocalOutput(
					context,
					inputs,
					kind,
					artifact,
					directory,
				);
			} catch (cause) {
				throw new FamilyArtifactError(`${id}: ${kind} build failed: ${cause}`, {
					cause,
				});
			}
		}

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
			if (bytes.byteLength !== file.size || sha256(bytes) !== file.sha256) {
				throw new FamilyArtifactError(
					`${id}: artifact integrity mismatch for ${file.path}`,
				);
			}
			await upload?.(
				`${prefix}/${file.path}`,
				bytes,
				file.path.endsWith('.css') ? 'text/css; charset=utf-8' : 'font/woff2',
			);
		}

		// Publish the manifest only after verifying all its files.
		await upload?.(
			`${prefix}/manifest.json`,
			Buffer.from(artifactJson(manifest)),
			'application/json',
		);
		completed.push(manifest);
		consola.success(
			`[artifacts] Ready ${id} ${kind}: ${manifest.files.length} files`,
		);
	}

	return completed;
}

export async function buildArtifacts(
	ids: string[],
	options: ArtifactBuildOptions,
): Promise<PreparedArtifact[]> {
	const registryUrl = options.registryUrl ?? 'https://api.fontsource.org';
	let revision = options.revision;
	if (!ids.length) {
		const catalog = await fetchFamilyCatalog(registryUrl, revision);
		revision = catalog.revision;
		ids = RegistryFamiliesSchema.parse(catalog.families).map(({ id }) => id);
	}

	const processor = await processorIdentity();
	const storage = options.upload ? await createUploader() : undefined;
	const upload = storage?.upload;
	const context = createFontContext();
	const completed: PreparedArtifact[] = [];
	const pointers: Record<string, string> = {};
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

				const [family] = snapshot.families;
				const artifact = sha256(
					JSON.stringify({ processor, family, subsets: snapshot.subsets }),
				);
				const pointer = `prepared/${id}/current.json`;
				const body = Buffer.from(artifactJson(artifact));
				if (options.skipCurrent && (await storage?.isCurrent(pointer, body))) {
					consola.info(`[artifacts] Already published ${id}`);
					continue;
				}

				const inputs = await snapshot.loadSources();
				const manifests = await prepareFamily(
					context,
					inputs,
					artifact,
					options.out,
					upload,
				);
				completed.push(...manifests);

				// Discovery waits for every declared kind of the family.
				pointers[id] = artifact;
				if (!options.stage) {
					const path = resolve(options.out, pointer);
					await mkdir(dirname(path), { recursive: true });
					await writeFile(path, body);
					await upload?.(pointer, body, 'application/json', true);
				}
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

	// Only complete shards may hand off pointers.
	if (options.stage) {
		await writeFile(options.stage, JSON.stringify(pointers));
	}

	if (import.meta.main && process.env.GITHUB_STEP_SUMMARY) {
		const built = Object.entries(pointers).map(
			([id, artifact]) => `- ${id}: ${artifact}`,
		);
		await appendFile(
			process.env.GITHUB_STEP_SUMMARY,
			[
				`Verified ${ids.length} families at \`${revision}\` (upload=${Boolean(options.upload)}).`,
				`Built ${built.length} family artifacts:`,
				...built,
				'',
			].join('\n'),
		);
	}
	return completed;
}

export async function promoteArtifacts(directory: string, shards: number) {
	const pointers = new Map<string, string>();
	for (let i = 1; i <= shards; i++) {
		const contents = await readJson(join(directory, `shard-${i}.json`));
		const shard = z.record(IdSchema, PreparedArtifactIdSchema).parse(contents);
		for (const [id, artifact] of Object.entries(shard)) {
			pointers.set(id, artifact);
		}
	}

	// Validate every shard before changing the first live pointer.
	const { upload } = await createUploader();
	const promote = fastq.promise(async ([id, artifact]: [string, string]) => {
		await upload(
			`prepared/${id}/current.json`,
			Buffer.from(artifactJson(artifact)),
			'application/json',
			true,
		);
	}, 8);
	await Promise.all([...pointers].map((entry) => promote.push(entry)));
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
			stage: { type: 'string' },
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
		stage: values.stage,
	});
}
