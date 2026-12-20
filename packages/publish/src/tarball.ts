import { execFileSync } from 'node:child_process';
import { hash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

import {
	assertPackageLicense,
	assertStyleReferences,
	digest,
	json,
	packageName,
	writeAssets,
} from '@fontsource-utils/packager';
import { packageContentHash } from '@fontsource-utils/packager/content';
import { compareStrings } from '@fontsource-utils/registry/content';
import {
	matchesOutput,
	PackageMetadataSchema,
} from '@fontsource-utils/registry/package-metadata';
import { PackageOutputSchema } from '@fontsource-utils/registry/package-output';
import {
	PROFILE,
	packageView,
} from '@fontsource-utils/registry/prepared-output';
import { IdSchema, Sha256Schema } from '@fontsource-utils/registry/views';
import { unpackTar } from 'modern-tar';
import { z } from 'zod';

import { checkProviderPath } from './baseline.ts';

const scope = {
	id: IdSchema,
	kind: z.enum(['static', 'variable']),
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
	version: z
		.string()
		.regex(/^(?:[6-9]|[1-9]\d+)\.\d+\.\d+(?:-rc\.(?:0|[1-9]\d*))?$/),
	integrity: z.string().regex(/^sha512-[A-Za-z0-9+/]{86}==$/),
});
const Manifest = z.strictObject({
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
	scopes: z
		.array(
			z.discriminatedUnion('status', [
				Ready,
				z.strictObject({ ...scope, status: z.enum(['unchanged', 'excluded']) }),
			]),
		)
		.min(1),
});
export type Release = z.infer<typeof Manifest>;
export type Candidate = z.infer<typeof Ready> & { name: string };
export interface Approval {
	approveRelease: string;
	approveSelection: string;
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
	execFileSync(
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
		{ cwd: join(built, kind) },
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
	const read = (name: string) => JSON.parse(textFile(name));
	const pkg = read('package.json');
	// Schema 1 archives predate external views. Never fall back on a missing v2 view.
	const view = viewPath
		? JSON.parse(await readFile(viewPath, 'utf8'))
		: { manifest: read('manifest.json'), metadata: read('metadata.json') };
	const manifest = PackageOutputSchema.parse(view.manifest);
	const metadata = PackageMetadataSchema.parse(view.metadata);
	if (
		viewPath &&
		pkg.fontsource !== packageView(metadata, manifest, entry.artifact).hash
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
		packageContentHash(files) !== entry.hash ||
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
	if (!out) {
		return;
	}
	const fonts: Record<string, { sha256: string; size: number }> = {};
	const text: { filename: string; content: Uint8Array }[] = [];
	for (const [filename, content] of [...files].sort(([a], [b]) =>
		compareStrings(a, b),
	)) {
		if (filename.startsWith('files/')) {
			fonts[filename] = { sha256: digest(content), size: content.byteLength };
		} else {
			text.push({ filename, content });
		}
	}
	await writeAssets(join(out, entry.kind, entry.id), text);
	await writeAssets(join(out, 'inventory', entry.kind), [
		{
			filename: `${entry.id}.json`,
			content: json({
				artifact: entry.artifact,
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
	return digest(
		JSON.stringify(release, (key, value) =>
			key === 'integrity' ? undefined : value,
		),
	);
}

export async function verifyRelease(
	root: string,
	approval?: Approval,
	out?: string,
) {
	const bytes = await readFile(join(root, 'manifest.json'));
	const releaseDigest = digest(bytes);
	if (approval && releaseDigest !== approval.approveRelease) {
		throw new Error('Release does not match approval');
	}
	const release = Manifest.parse(JSON.parse(bytes.toString()));
	if (
		approval &&
		(release.schemaVersion !== 2 || release.channel !== undefined)
	) {
		throw new Error('Historical archives are for offline verification only');
	}
	const selection = selectionDigest(release);
	if (approval && (!selection || selection !== approval.approveSelection)) {
		throw new Error('Registry selection does not match approval');
	}
	const changed: Candidate[] = [];
	const seen = new Set<string>();
	for (const row of release.scopes) {
		const name = packageName(row.id, row.kind === 'variable');
		if (seen.has(name) || (release.registry && !row.artifact)) {
			throw new Error(`Invalid release scope: ${name}`);
		}
		seen.add(name);
		if (row.status !== 'ready') {
			continue;
		}
		if (
			!row.destination.endsWith(`/${row.id}`) ||
			row.version.includes('-rc.') !== (release.channel === 'rc')
		) {
			throw new Error(`Wrong destination or version: ${name}`);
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
