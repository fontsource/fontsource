import { hash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

import {
	compareStrings,
	packageView,
	sha256,
} from '@fontsource-utils/formats/content';
import { parseJson } from '@fontsource-utils/formats/json';
import {
	matchesOutput,
	PackageMetadataSchema,
} from '@fontsource-utils/formats/package-metadata';
import { packageName } from '@fontsource-utils/formats/package-name';
import { PackageOutputSchema } from '@fontsource-utils/formats/package-output';
import { PackageKindSchema } from '@fontsource-utils/formats/published-packages';
import { hasPackageManifest } from '@fontsource-utils/formats/release-versions';
import { IdSchema, Sha256Schema } from '@fontsource-utils/formats/views';
import {
	assertPackageLicense,
	assertStyleReferences,
	json,
	packageDescription,
	writeAssets,
} from '@fontsource-utils/packager';
import { packageContentHash } from '@fontsource-utils/packager/content';
import { PROFILE } from '@fontsource-utils/registry/prepared-output';
import { logger } from '@fontsource-utils/telemetry/logger';
import { unpackTar } from 'modern-tar';
import { x } from 'tinyexec';
import { z } from 'zod';

import {
	ArchiveIntegritySchema,
	checkProviderPath,
	inventoryPath,
	PackageSchema,
} from './baseline.ts';

const scope = {
	id: IdSchema,
	kind: PackageKindSchema,
	artifact: Sha256Schema.optional(),
	hash: Sha256Schema,
};
const Ready = z.strictObject({
	...scope,
	status: z.literal('ready'),
	destination: z
		.string()
		.regex(
			/^fonts\/(?:google|google-icons|fontsource)\/(?:static|variable)\/[a-z0-9-]+$/,
		),
	version: PackageSchema.shape.version.refine(
		hasPackageManifest,
		'Expected a manifest package version',
	),
	integrity: ArchiveIntegritySchema,
});
const Manifest = z
	.strictObject({
		schemaVersion: z.union([z.literal(1), z.literal(2)]),
		// Older seals include a channel and can only be replayed offline.
		channel: z.enum(['rc', 'stable']).optional(),
		baseline: Sha256Schema,
		registry: z
			.strictObject({
				registryRevision: z.string().regex(/^[a-f0-9]{40}$/),
				processor: Sha256Schema,
				packager: Sha256Schema,
				profile: z.literal(PROFILE),
			})
			.nullable(),
		scopes: z.array(
			z.discriminatedUnion('status', [
				Ready,
				z.strictObject({ ...scope, status: z.enum(['unchanged', 'excluded']) }),
			]),
		),
		deprecations: z
			.array(
				z.strictObject({
					name: PackageSchema.shape.name,
					message: z.string().trim().min(1),
				}),
			)
			.optional(),
	})
	.refine(
		(release) => release.scopes.length || release.deprecations?.length,
		'Empty release',
	);
export type Release = z.infer<typeof Manifest>;
export type Candidate = z.infer<typeof Ready> & { name: string };
export interface Seals {
	releaseDigest: string;
	selectionDigest: string;
}

// Each entry point may consume the prepare job's seals only in its own job.
export function jobRelease(job: 'publish' | 'confirm') {
	const {
		GITHUB_REPOSITORY,
		GITHUB_REF,
		GITHUB_JOB,
		GITHUB_EVENT_NAME,
		RUNNER_TEMP,
		RELEASE,
		SELECTION,
	} = process.env;
	if (
		GITHUB_REPOSITORY !== 'fontsource/font-files' ||
		GITHUB_REF !== 'refs/heads/main' ||
		GITHUB_JOB !== job ||
		GITHUB_EVENT_NAME !== 'repository_dispatch' ||
		!RUNNER_TEMP
	) {
		throw new Error('Publication requires the font-files release job');
	}
	return {
		release: join(RUNNER_TEMP, 'release'),
		releaseDigest: Sha256Schema.parse(RELEASE),
		selectionDigest: Sha256Schema.parse(SELECTION),
	};
}

// npm flattens the scope separator. Keep the two scopes apart: @fontsource/variable-x
// and @fontsource-variable/x would otherwise overwrite each other's archive.
export function tarball(
	root: string,
	{ name, kind, version }: Pick<Candidate, 'name' | 'kind' | 'version'>,
) {
	return join(
		root,
		'tarballs',
		kind,
		`${name.slice(1).replace('/', '-')}-${version}.tgz`,
	);
}

const integrity = (bytes: Buffer) =>
	`sha512-${hash('sha512', bytes, 'base64')}`;

export type PendingPackage = Omit<Candidate, 'integrity'> & {
	occupied?: string;
};

export async function pack(
	root: string,
	built: string,
	kind: Candidate['kind'],
	entries: PendingPackage[],
) {
	const target = join(root, 'tarballs', kind);
	await mkdir(target, { recursive: true });
	await x(
		'npm',
		[
			'pack',
			'--offline',
			'--ignore-scripts',
			'--silent',
			'--pack-destination',
			target,
			...entries.map(({ id }) => `./${id}`),
		],
		{
			nodePath: false,
			throwOnError: true,
			nodeOptions: { cwd: join(built, kind) },
		},
	);
	const packed: Release['scopes'] = [];
	for (const { name, occupied, ...entry } of entries) {
		const actual = integrity(await readFile(tarball(root, { ...entry, name })));
		if (occupied && occupied !== actual) {
			throw new Error(
				`${name}@${entry.version}: different archive integrity; recover the original release`,
			);
		}
		packed.push({ ...entry, integrity: actual });
	}
	return packed;
}

const ArchivePackage = PackageSchema.extend({
	description: z.string().optional(),
	fontsource: z.string().optional(),
	license: z.string(),
});
const ArchiveView = z.object({
	displayName: z.string().min(1).optional(),
	manifest: PackageOutputSchema,
	metadata: PackageMetadataSchema,
});

export async function readTarball(root: string, entry: Candidate) {
	const bytes = await readFile(tarball(root, entry));
	if (integrity(bytes) !== entry.integrity) {
		throw new Error(`Integrity mismatch: ${entry.name}`);
	}
	return bytes;
}

async function inspect(
	bytes: Buffer,
	entry: Candidate,
	viewPath: string | undefined,
	out?: string,
) {
	const files = new Map<string, Uint8Array>();
	for (const { header, data } of await unpackTar(
		gunzipSync(bytes, { maxOutputLength: 512 * 1024 * 1024 }),
		{ strict: true },
	)) {
		const name = header.name.slice('package/'.length);
		if (
			!data?.length ||
			header.type !== 'file' ||
			!header.name.startsWith('package/') ||
			files.has(name) ||
			!/^(?:(?:files|scss)\/)?[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(name)
		) {
			throw new Error(`Invalid archive entry: ${header.name}`);
		}
		files.set(name, data);
	}
	const textFile = (path: string) =>
		Buffer.from(files.get(path) ?? []).toString();
	const read = (name: string): unknown => parseJson(textFile(name));
	const pkg = ArchivePackage.parse(read('package.json'));
	// Schema 1 archives predate external views. Never fall back on a missing v2 view.
	const { manifest, metadata, displayName } = ArchiveView.parse(
		viewPath
			? parseJson(await readFile(viewPath, 'utf8'))
			: { manifest: read('manifest.json'), metadata: read('metadata.json') },
	);
	if (
		viewPath &&
		(pkg.fontsource !== packageView(metadata, manifest, entry.artifact).hash ||
			// The display name is outside the pin. Check it against the sealed descriptor.
			pkg.description !== packageDescription(displayName ?? metadata.family))
	) {
		throw new Error(`Package view mismatch: ${entry.name}`);
	}
	checkProviderPath(entry.destination, entry.id, entry.kind, metadata.provider);
	const required = new Set([
		'package.json',
		...(viewPath ? [] : ['manifest.json', 'metadata.json']),
		'LICENSE',
		'index.d.css.ts',
		'README.md',
		'scss/metadata.scss',
		...Object.keys(manifest.entrypoints),
		...manifest.faces.flatMap((face) =>
			face.sources.map((source) => `files/${source.filename}`),
		),
	]);
	if (
		pkg.name !== entry.name ||
		pkg.version !== entry.version ||
		pkg.publishHash !== entry.hash ||
		metadata.id !== entry.id ||
		!matchesOutput(metadata, manifest, entry.kind === 'variable') ||
		files.size !== required.size ||
		[...required].some((name) => !files.has(name))
	) {
		throw new Error(`Incomplete or inconsistent archive for ${entry.name}`);
	}
	assertPackageLicense(metadata, pkg.license, textFile('LICENSE'));
	for (const path of Object.keys(manifest.entrypoints)) {
		assertStyleReferences(entry.name, manifest, path, textFile(path));
	}
	// When extracting, reuse the inventory hashes instead of hashing each font twice.
	const fonts: Record<string, { sha256: string; size: number }> = {};
	if (out) {
		for (const [filename, content] of [...files].sort(([a], [b]) =>
			compareStrings(a, b),
		)) {
			if (filename.startsWith('files/')) {
				fonts[filename] = { sha256: sha256(content), size: content.byteLength };
				files.delete(filename);
			}
		}
	}
	if (packageContentHash(files, fonts) !== entry.hash) {
		throw new Error(`Inconsistent package hash: ${entry.name}`);
	}
	if (!out) {
		return;
	}
	await writeAssets(
		join(out, entry.destination),
		[...files].map(([filename, content]) => ({ filename, content })),
	);
	await writeAssets(out, [
		{
			filename: inventoryPath(entry.id, entry.kind),
			content: json({
				artifact: entry.artifact,
				displayName,
				metadata,
				manifest,
				files: fonts,
			}),
		},
	]);
}

// The trusted selection commits to scope membership, destinations, versions and content
// before packing. The release digest additionally binds the exact compressed bytes.
export function selectionDigest(release: Release) {
	if (!release.registry) {
		return;
	}
	return sha256(
		JSON.stringify(release, (key, value) =>
			key === 'integrity' ? undefined : value,
		),
	);
}

export async function verifyRelease(root: string, seals?: Seals, out?: string) {
	const bytes = await readFile(join(root, 'manifest.json'));
	const releaseDigest = sha256(bytes);
	if (seals && releaseDigest !== seals.releaseDigest) {
		throw new Error('Release does not match seals');
	}
	const release = Manifest.parse(parseJson(bytes.toString()));
	if (seals && (release.schemaVersion !== 2 || release.channel !== undefined)) {
		throw new Error('Historical archives are for offline verification only');
	}
	const selection = selectionDigest(release);
	if (seals && (!selection || selection !== seals.selectionDigest)) {
		throw new Error('Registry selection does not match seals');
	}
	const changed: Candidate[] = [];
	const seen = new Set<string>();
	for (const { name } of release.deprecations ?? []) {
		if (seen.has(name)) {
			throw new Error(`Duplicate deprecation: ${name}`);
		}
		seen.add(name);
	}
	for (const row of release.scopes) {
		const name = packageName(row.id, row.kind);
		if (seen.has(name) || (release.registry && !row.artifact)) {
			throw new Error(`Invalid release scope: ${name}`);
		}
		seen.add(name);
		if (row.status !== 'ready') {
			continue;
		}
		if (row.version.includes('-rc.') !== (release.channel === 'rc')) {
			throw new Error(`Wrong version: ${name}`);
		}
		const entry = { ...row, name };
		const viewPath =
			release.schemaVersion === 2
				? join(root, 'views', entry.kind, `${entry.id}.json`)
				: undefined;
		await inspect(await readTarball(root, entry), entry, viewPath, out);
		changed.push(entry);
	}
	return { ...release, releaseDigest, selection, changed };
}

if (import.meta.main) {
	const [, , root] = process.argv;
	if (!root) {
		throw new Error('Specify an archive directory');
	}
	const verified = await verifyRelease(root);
	logger.info('Verified packages offline', {
		operation: 'release.verify',
		packages: verified.changed.length,
		releaseDigest: verified.releaseDigest,
	});
}
