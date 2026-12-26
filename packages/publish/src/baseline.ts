import { readdir } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';

import { compareStrings } from '@fontsource-utils/formats/content';
import { PreparedArtifactIdSchema } from '@fontsource-utils/formats/prepared-artifacts';
import {
	hasPackageManifest,
	PublicationIndexSchema,
	type PublishedPackages,
} from '@fontsource-utils/formats/published-packages';
import { Sha256Schema } from '@fontsource-utils/formats/views';
import { digest, json, packageName } from '@fontsource-utils/packager';
import { exists, readJson } from '@fontsource-utils/packager/storage';
import { z } from 'zod';

type Kind = keyof PublishedPackages[string];

export const PackageSchema = z.object({
	name: z.string().regex(/^@fontsource(?:-variable)?\/[a-z0-9][a-z0-9-]*$/),
	version: z.string().regex(/^\d+\.\d+\.\d+(?:-rc\.(?:0|[1-9]\d*))?$/),
	publishHash: z.string().optional(),
});

const Inventory = z.object({ artifact: PreparedArtifactIdSchema });

interface LocalPackage {
	path: string;
	metadata: z.infer<typeof PackageSchema>;
}

interface Edition {
	destination: string;
	kind: Kind;
	id: string;
}

export function packagePaths({ destination, kind, id }: Edition) {
	return [destination, `metadata/artifacts/${kind}/${id}.json`];
}

// Adding a provider never implicitly authorizes moving existing npm packages.
function canMovePackage(from: string, to: string) {
	return (
		(from === 'google' && to === 'fontsource') ||
		(from === 'fontsource' && to === 'google')
	);
}

export function checkProviderPath(
	path: string,
	id: string,
	kind: Kind,
	provider: string,
) {
	if (
		path.split('/').length === 4 &&
		path !== `fonts/${provider}/${kind}/${id}`
	) {
		throw new Error(
			`Provider changed for ${packageName(id, kind === 'variable')}`,
		);
	}
}

export async function loadBaseline(repository: string) {
	const config = z
		.object({
			packages: z.array(z.string()).min(1),
			exclude: z.array(z.string()).default([]),
		})
		.parse(await readJson(join(repository, 'font-publish.json')));
	const roots = new Set(
		config.packages.map((path) =>
			relative(repository, resolve(repository, path)),
		),
	);
	for (const root of roots) {
		if (!/^fonts\/[a-z-]+$/.test(root)) {
			throw new Error(`Unsupported package root ${root}`);
		}
	}
	const nested = new Map<string, Kind>();
	for (const provider of ['google', 'google-icons', 'fontsource']) {
		for (const kind of ['static', 'variable'] as const) {
			const root = `fonts/${provider}/${kind}`;
			nested.set(root, kind);
			roots.add(root);
		}
	}
	const path = join(repository, 'metadata/published.json');
	const published = PublicationIndexSchema.parse(await readJson(path));
	const packages = new Map<string, LocalPackage>();
	const editions = new Map<string, Edition & { preview: boolean }>();
	for (const root of roots) {
		// Git omits empty directories as individual packages migrate.
		if (!(await exists(join(repository, root)))) {
			continue;
		}
		for (const entry of await readdir(join(repository, root), {
			withFileTypes: true,
		})) {
			if (!entry.isDirectory()) {
				continue;
			}
			const directory = join(root, entry.name);
			if (nested.has(directory)) {
				if (await exists(join(repository, directory, 'package.json'))) {
					throw new Error(`Reserved package directory ${directory}`);
				}
				continue;
			}
			const metadata = PackageSchema.parse(
				await readJson(join(repository, directory, 'package.json')),
			);
			const kind = nested.get(root);
			if (
				metadata.name.split('/')[1] !== entry.name ||
				Boolean(kind) !== hasPackageManifest(metadata.version) ||
				(kind && metadata.name !== packageName(entry.name, kind === 'variable'))
			) {
				throw new Error(`Unexpected package directory ${directory}`);
			}
			if (kind) {
				if (editions.has(metadata.name)) {
					throw new Error(`Duplicate package ${metadata.name}`);
				}
				// Only the first v6 candidate can coexist with a flat package.
				// Once migrated, a version mismatch must fail, never become a preview.
				const version = published[entry.name]?.[kind];
				const preview = !version || !hasPackageManifest(version);
				editions.set(metadata.name, {
					destination: directory,
					id: entry.name,
					kind,
					preview,
				});
				if (preview) {
					continue;
				}
			}
			if (packages.has(metadata.name)) {
				throw new Error(`Duplicate package ${metadata.name}`);
			}
			packages.set(metadata.name, { path: directory, metadata });
		}
	}

	// A proposal can have the right bytes without ever having been published.
	function stampedPackage(id: string, kind: Kind) {
		const pkg = packages.get(packageName(id, kind === 'variable'));
		if (
			pkg?.metadata.publishHash &&
			pkg.metadata.version === published[id]?.[kind]
		) {
			return { version: pkg.metadata.version, hash: pkg.metadata.publishHash };
		}
	}
	for (const [id, versions] of Object.entries(published)) {
		for (const kind of ['static', 'variable'] as const) {
			const version = versions[kind];
			if (!version) {
				continue;
			}
			const name = packageName(id, kind === 'variable');
			const descriptor = packages.get(name)?.metadata;
			if (
				descriptor?.version !== version ||
				(hasPackageManifest(version) &&
					!Sha256Schema.safeParse(descriptor.publishHash).success)
			) {
				throw new Error(`Unconfirmed descriptor: ${name}`);
			}
		}
	}
	const fingerprint = digest(
		json({
			config,
			published,
			packages: [...packages].sort(([a], [b]) => compareStrings(a, b)),
		}),
	);
	return {
		editions,
		// Only a verified replacement can remove an existing package. Never take
		// the old path from an archive or delete an unconfirmed sibling.
		replacedPaths(entries: { name: string }[]) {
			return entries
				.flatMap(({ name }) => {
					const edition = editions.get(name);
					return [
						packages.get(name)?.path,
						edition?.preview && edition.destination,
					];
				})
				.filter((path) => typeof path === 'string');
		},
		published,
		exclude: new Set(config.exclude),
		fingerprint,
		stampedPackage,
		async publishedArtifact(id: string, kind: Kind) {
			const pkg = stampedPackage(id, kind);
			if (!pkg || !hasPackageManifest(pkg.version)) {
				return;
			}
			const { artifact } = Inventory.parse(
				await readJson(
					join(repository, 'metadata/artifacts', kind, `${id}.json`),
				),
			);
			return { artifact, hash: pkg.hash };
		},
		// Only verified replacements may remove the old provider directory.
		destination(id: string, kind: Kind, provider: string) {
			const name = packageName(id, kind === 'variable');
			const existing = editions.get(name);
			const root = `fonts/${provider}/${kind}`;
			if (!nested.has(root)) {
				throw new Error(`Unsupported provider ${provider}`);
			}
			if (
				existing &&
				!canMovePackage(existing.destination.split('/')[1], provider)
			) {
				checkProviderPath(existing.destination, id, kind, provider);
			}
			return join(root, id);
		},
	};
}
