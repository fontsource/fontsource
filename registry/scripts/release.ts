import { spawn } from 'node:child_process';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { getHash } from '@fontsource-utils/publish/hash';
import { z } from 'zod';

import {
	IdSchema,
	RegistryFamiliesSchema,
	RegistryFamilyDetailSchema,
} from '../views.ts';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const PackageSchema = z
	.object({
		name: z.string().regex(/^@fontsource(?:-variable)?\/[a-z0-9][a-z0-9-]*$/),
		version: z.string().regex(/^\d+\.\d+\.\d+$/),
		publishHash: z.string().optional(),
	})
	.passthrough();
const json = async (path: string): Promise<unknown> =>
	JSON.parse(await readFile(path, 'utf8'));
const writeJson = (path: string, value: unknown) =>
	writeFile(path, `${JSON.stringify(value, null, 2)}\n`);

interface ReleasePackage {
	name: string;
	id: string;
	kind: 'static' | 'variable';
	directory: string;
	destination: string;
	version: string;
	hash: string;
	changed: boolean;
}

export interface ReleaseOptions {
	fontFiles: string;
	out: string;
	registryUrl?: string;
}

function inside(root: string, path: string): string {
	const result = resolve(root, path);
	const child = relative(root, result);
	if (!child || child.startsWith('..') || isAbsolute(child)) {
		throw new Error(`Path escapes release root: ${path}`);
	}
	return result;
}

const run = (entry: string, args: string[], cwd: string) =>
	new Promise<void>((resolve, reject) => {
		const child = spawn(process.execPath, [join(ROOT, entry), ...args], {
			cwd,
			stdio: 'inherit',
		});
		child.once('error', reject);
		child.once('exit', (code) =>
			code === 0
				? resolve()
				: reject(new Error(`${entry} exited with ${code}`)),
		);
	});

// A v6 import removal changes the next version, not whether we can release.
// Compare local package roots only. The v5 → v6 migration is already a major.
async function nextVersion(
	previous: string | undefined,
	source: string,
	version: string,
) {
	const [major, minor, patch] = version.split('.').map(Number);
	if (!previous || major < 6) {
		return '6.0.0';
	}
	const current = new Set(await readdir(source));
	const removed = (await readdir(previous)).some(
		(file) => file.endsWith('.css') && !current.has(file),
	);
	return removed ? `${major + 1}.0.0` : `${major}.${minor}.${patch + 1}`;
}

async function availableVersion(name: string, candidate: string, hash: string) {
	let version = candidate;
	while (true) {
		const response = await fetch(
			`https://registry.npmjs.org/${name}/${version}`,
			{
				signal: AbortSignal.timeout(30_000),
			},
		);
		if (response.status === 404) {
			return version;
		}
		if (!response.ok) {
			throw new Error(
				`Cannot resolve ${name}@${version}: npm returned ${response.status}`,
			);
		}
		const published = PackageSchema.parse(await response.json());
		if (published.name !== name || published.version !== version) {
			throw new Error(`npm package identity mismatch for ${name}@${version}`);
		}
		// An earlier run may have published without committing font-files. Reuse
		// matching content; the publisher still verifies the complete tarball.
		if (published.publishHash === hash) {
			return version;
		}
		const [major, minor, patch] = version.split('.').map(Number);
		version = `${major}.${minor}.${patch + 1}`;
	}
}

export async function planRelease(ids: string[], options: ReleaseOptions) {
	const repository = resolve(options.fontFiles);
	const output = resolve(options.out);
	const origin = options.registryUrl ?? 'https://api.fontsource.org';
	try {
		await stat(output);
		throw new Error('Release output must be a new directory');
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
			throw error;
		}
	}
	if (!ids.length) {
		const response = await fetch(new URL('/v1/registry/families', origin), {
			signal: AbortSignal.timeout(30_000),
		});
		if (!response.ok) {
			throw new Error(`Registry request failed: ${response.status}`);
		}
		ids = RegistryFamiliesSchema.parse(await response.json()).map(
			({ id }) => id,
		);
	}
	for (const id of ids) {
		IdSchema.parse(id);
	}
	const config = z
		.object({
			packages: z.array(z.string()).min(1),
			exclude: z.array(z.string()).default([]),
		})
		.parse(await json(join(repository, 'font-publish.json')));
	const roots = new Set(
		config.packages.map((path) =>
			relative(repository, inside(repository, path)),
		),
	);
	const baseline = new Map<
		string,
		{ path: string; metadata: z.infer<typeof PackageSchema> }
	>();
	for (const root of roots) {
		for (const entry of await readdir(join(repository, root), {
			withFileTypes: true,
		})) {
			if (!entry.isDirectory()) {
				continue;
			}
			const directory = join(root, entry.name);
			const metadata = PackageSchema.parse(
				await json(join(repository, directory, 'package.json')),
			);
			if (baseline.has(metadata.name)) {
				throw new Error(`Duplicate package ${metadata.name}`);
			}
			baseline.set(metadata.name, { path: directory, metadata });
		}
	}
	await mkdir(output, { recursive: true });
	await run(
		'packages/cli/dist/cli.mjs',
		[
			'build',
			...ids,
			'--out',
			join(output, 'packages'),
			'--registry-url',
			origin,
		],
		ROOT,
	);
	const plan: ReleasePackage[] = [];
	for (const kind of ['static', 'variable'] as const) {
		const directory = join(output, 'packages', kind);
		await mkdir(directory, { recursive: true });
		for (const entry of await readdir(directory, { withFileTypes: true })) {
			if (!entry.isDirectory()) {
				continue;
			}
			const source = join(directory, entry.name);
			const metadata = RegistryFamilyDetailSchema.parse(
				await json(join(source, 'metadata.json')),
			);
			const pkg = PackageSchema.parse(await json(join(source, 'package.json')));
			const expected = `@fontsource${kind === 'variable' ? '-variable' : ''}/${metadata.id}`;
			if (pkg.name !== expected || entry.name !== metadata.id) {
				throw new Error('Generated package identity mismatch');
			}
			if (config.exclude.includes(pkg.name)) {
				continue;
			}
			const previous = baseline.get(pkg.name);
			const root =
				kind === 'variable'
					? metadata.provider === 'google-icons'
						? 'fonts/variable-icons'
						: 'fonts/variable'
					: metadata.provider === 'google-icons'
						? 'fonts/icons'
						: metadata.provider === 'google'
							? 'fonts/google'
							: 'fonts/other';
			if (!previous && !roots.has(root)) {
				throw new Error(`Missing font-files package root ${root}`);
			}
			const destination = previous?.path ?? join(root, metadata.id);
			inside(repository, destination);
			if (!/^[a-zA-Z0-9_./-]+$/.test(destination)) {
				throw new Error(`Unsupported package directory ${destination}`);
			}
			pkg.version = previous?.metadata.version ?? '6.0.0';
			if (previous?.metadata.publishHash) {
				pkg.publishHash = previous.metadata.publishHash;
			} else {
				delete pkg.publishHash;
			}
			const hash = await getHash(source);
			const changed = hash !== previous?.metadata.publishHash;
			if (changed) {
				const candidate = await nextVersion(
					previous ? join(repository, previous.path) : undefined,
					source,
					pkg.version,
				);
				pkg.version = await availableVersion(pkg.name, candidate, hash);
			}
			await writeJson(join(source, 'package.json'), pkg);
			plan.push({
				name: pkg.name,
				id: metadata.id,
				kind,
				directory: relative(output, source),
				destination,
				version: pkg.version,
				hash,
				changed,
			});
		}
	}
	await writeJson(join(output, 'release-plan.json'), plan);
	console.log(
		`[release] ${plan.filter((pkg) => pkg.changed).length} changed packages out of ${plan.length}`,
	);
	return plan;
}

if (import.meta.main) {
	const { values } = parseArgs({
		options: {
			'font-files': { type: 'string' },
			out: { type: 'string' },
			fonts: { type: 'string' },
			'registry-url': { type: 'string' },
		},
	});
	if (!values['font-files'] || !values.out) {
		throw new Error('Specify --font-files and --out');
	}
	await planRelease(values.fonts?.split(',').filter(Boolean) ?? [], {
		fontFiles: values['font-files'],
		out: values.out,
		registryUrl: values['registry-url'],
	});
}
