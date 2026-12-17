import { readdir } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';

import { digest, json, packageName } from '@fontsource-utils/packager';
import { exists, readJson } from '@fontsource-utils/packager/storage';
import { compareStrings } from '@fontsource-utils/registry/content';
import {
	type PublishedPackages,
	PublishedPackagesSchema,
} from '@fontsource-utils/registry/published-packages';
import { Sha256Schema } from '@fontsource-utils/registry/views';
import { z } from 'zod';

type Kind = keyof PublishedPackages[string];

export const PackageSchema = z.object({
	name: z.string().regex(/^@fontsource(?:-variable)?\/[a-z0-9][a-z0-9-]*$/),
	version: z.string().regex(/^\d+\.\d+\.\d+(?:-rc\.(?:0|[1-9]\d*))?$/),
	publishHash: z.string().optional(),
});

interface LocalPackage {
	path: string;
	metadata: z.infer<typeof PackageSchema>;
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

export async function loadBaseline(
	repository: string,
	{
		index,
		configRoot = repository,
	}: { index: 'required' | 'optional' | 'ignore'; configRoot?: string },
) {
	const config = z
		.object({
			providerLayout: z.literal(true).optional(),
			packages: z.array(z.string()).min(1),
			exclude: z.array(z.string()).default([]),
		})
		.parse(await readJson(join(configRoot, 'font-publish.json')));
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
	if (config.providerLayout) {
		for (const provider of ['google', 'google-icons', 'fontsource']) {
			for (const kind of ['static', 'variable'] as const) {
				const root = `fonts/${provider}/${kind}`;
				nested.set(root, kind);
				roots.add(root);
			}
		}
	}
	const path = join(repository, 'metadata/published.json');
	const published: PublishedPackages =
		index === 'required' || (index === 'optional' && (await exists(path)))
			? PublishedPackagesSchema.parse(await readJson(path))
			: {};
	const packages = new Map<string, LocalPackage>();
	for (const root of roots) {
		// Git omits empty directories as individual packages migrate.
		if (config.providerLayout && !(await exists(join(repository, root)))) {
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
				(kind && metadata.name !== packageName(entry.name, kind === 'variable'))
			) {
				throw new Error(`Unexpected package directory ${directory}`);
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
			return pkg;
		}
	}
	if (index === 'required') {
		for (const [id, versions] of Object.entries(published)) {
			for (const kind of ['static', 'variable'] as const) {
				const version = versions[kind];
				if (
					version &&
					Number.parseInt(version, 10) >= 6 &&
					!Sha256Schema.safeParse(
						stampedPackage(id, kind)?.metadata.publishHash,
					).success
				) {
					throw new Error(
						`Unconfirmed descriptor: ${packageName(id, kind === 'variable')}`,
					);
				}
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
		roots,
		packages,
		published,
		exclude: new Set(config.exclude),
		fingerprint,
		stampedPackage,
		// Changing upstream provider must not silently move an existing package.
		destination(id: string, kind: Kind, provider: string) {
			const existing = packages.get(packageName(id, kind === 'variable'));
			if (config.providerLayout) {
				const root = `fonts/${provider}/${kind}`;
				if (!nested.has(root)) {
					throw new Error(`Unsupported provider ${provider}`);
				}
				// Only migrate flat v5 paths. A subsequent provider change requires review.
				if (existing) {
					checkProviderPath(existing.path, id, kind, provider);
				}
				return join(root, id);
			}
			if (existing) {
				return existing.path;
			}
			const root = packageRoot(provider, kind);
			if (!roots.has(root)) {
				throw new Error(`Missing font-files package root ${root}`);
			}
			return join(root, id);
		},
	};
}

function packageRoot(provider: string, kind: Kind) {
	if (kind === 'variable') {
		return provider === 'google-icons'
			? 'fonts/variable-icons'
			: 'fonts/variable';
	}
	if (provider === 'google-icons') {
		return 'fonts/icons';
	}
	return provider === 'google' ? 'fonts/google' : 'fonts/other';
}
