import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import {
	matchesOutput,
	PackageMetadataSchema,
} from '@fontsource-utils/registry/package-metadata';
import {
	type PackageOutputManifest,
	PackageOutputSchema,
} from '@fontsource-utils/registry/package-output';
import { preparedArtifactUrl } from '@fontsource-utils/registry/prepared-artifacts';
import { IdSchema, Sha256Schema } from '@fontsource-utils/registry/views';
import { z } from 'zod';

import { registryUrl } from './download.ts';
import { packageContentHash } from './render/content.ts';
import {
	assertFontInventory,
	assertPackageLicense,
	assertStyleReferences,
	digest,
	json,
	packageName,
	packageText,
	renderStyles,
	writeAssets,
} from './render/package.ts';
import {
	exists,
	forEachConcurrent,
	readJson,
	readLocalObject,
	readObject,
	stage,
} from './storage.ts';

const Inventory = z.strictObject({
	artifact: Sha256Schema.optional(),
	css: z.record(z.string(), Sha256Schema).optional(),
	files: z.record(
		z.string().regex(/^files\/[A-Za-z0-9][A-Za-z0-9._-]*\.woff2$/),
		z.object({ sha256: Sha256Schema, size: z.number().int().positive() }),
	),
});
const Package = z.object({
	name: z.string(),
	license: z.string().min(1),
	version: z.string().min(1),
	publishHash: z.string().optional(),
});
const kinds = ['static', 'variable'] as const;

export async function localIds(root: string) {
	const ids = new Set<string>();
	for (const kind of kinds) {
		const inventory = join(root, 'inventory', kind);
		if (await exists(inventory)) {
			for (const file of await readdir(inventory)) {
				if (!file.endsWith('.json')) {
					throw new Error(`Invalid inventory ${file}`);
				}
				ids.add(IdSchema.parse(file.slice(0, -5)));
			}
		}
		const path = join(root, kind);
		if (await exists(path)) {
			for (const id of await readdir(path)) {
				ids.add(IdSchema.parse(id));
			}
		}
	}
	if (!ids.size) {
		throw new Error(`No packages in ${root}`);
	}
	return [...ids].sort();
}

async function filesAt(directory: string, skipFonts: boolean) {
	const files: string[] = [];
	for (const file of await readdir(directory, { withFileTypes: true })) {
		if (file.isSymbolicLink()) {
			throw new Error(`Unexpected symlink: ${file.name}`);
		}
		if (file.isDirectory()) {
			if (file.name === 'files' && skipFonts) {
				continue;
			}
			for (const name of await filesAt(join(directory, file.name), false)) {
				files.push(`${file.name}/${name}`);
			}
		} else {
			files.push(file.name);
		}
	}
	return files.sort();
}

async function readPinnedStyles(
	source: string,
	manifest: PackageOutputManifest,
	css: Record<string, string>,
) {
	const names = Object.keys(manifest.entrypoints);
	if (names.length !== Object.keys(css).length) {
		throw new Error(`Invalid CSS inventory ${source}`);
	}
	const styles: { filename: string; content: string }[] = [];
	for (const filename of names) {
		const content = await readFile(join(source, filename), 'utf8');
		if (digest(content) !== css[filename]) {
			throw new Error(`${filename}: artifact integrity mismatch`);
		}
		styles.push({ filename, content });
	}
	return styles;
}

async function readPackage(
	from: string,
	id: string,
	kind: (typeof kinds)[number],
) {
	const source = join(from, kind, id);
	const index = join('inventory', kind, `${id}.json`);
	if (!(await exists(source))) {
		if (await exists(join(from, index))) {
			throw new Error(`Missing package ${source}`);
		}
		return;
	}
	const metadata = PackageMetadataSchema.parse(
		await readJson(join(source, 'metadata.json')),
	);
	const manifest = PackageOutputSchema.parse(
		await readJson(join(source, 'manifest.json')),
	);
	const pkg = Package.parse(await readJson(join(source, 'package.json')));
	const inventory = Inventory.parse(await readJson(join(from, index)));
	const variable = kind === 'variable';
	if (
		metadata.id !== id ||
		pkg.name !== packageName(id, variable) ||
		!matchesOutput(metadata, manifest, variable)
	) {
		throw new Error(`Inconsistent package ${source}`);
	}
	assertFontInventory(source, manifest, inventory.files);
	const license = await readFile(join(source, 'LICENSE'), 'utf8');
	assertPackageLicense(metadata, pkg.license, license);
	// Recreate text once from the checked-in contract, never from live metadata.
	const styles = inventory.css
		? await readPinnedStyles(source, manifest, inventory.css)
		: renderStyles(manifest);
	for (const { filename, content } of styles) {
		assertStyleReferences(pkg.name, manifest, filename, content);
	}
	const assets = [
		...packageText({ ...pkg, metadata, manifest }),
		...styles,
		{ filename: 'LICENSE', content: license },
	];
	const hash = packageContentHash(
		assets.map(({ filename, content }) => [filename, content]),
		inventory.files,
	);
	if (pkg.publishHash && pkg.publishHash !== hash) {
		throw new Error(`${pkg.name}: stale publishHash`);
	}

	async function write(options: {
		out: string;
		cache?: string;
		offline?: boolean;
		version?: string;
	}) {
		const directory = join(options.out, kind, id);
		const { version } = options;
		const files = assets.map((asset) => {
			if (!version || asset.filename !== 'package.json') {
				return asset;
			}
			const descriptor = JSON.parse(asset.content);
			return {
				filename: asset.filename,
				content: json({ ...descriptor, version, publishHash: hash }),
			};
		});
		await writeAssets(directory, files);
		await forEachConcurrent(
			Object.entries(inventory.files),
			async ([filename, ref]) => {
				const path = join(source, filename);
				let content: Uint8Array;
				if (await exists(path)) {
					content = await readLocalObject(path, ref);
				} else {
					if (!inventory.artifact) {
						throw new Error(`No prepared artifact for ${path}`);
					}
					const url = new URL(
						`${preparedArtifactUrl(id, kind, inventory.artifact)}/${filename}`,
						registryUrl,
					);
					content = await readObject(ref, url, options);
				}
				await writeAssets(directory, [{ filename, content }]);
			},
		);
	}

	async function verify(textOnly: boolean) {
		// Verification must not repair missing files from the cache or network.
		for (const { filename, content } of assets) {
			if (inventory.css && filename.endsWith('.css')) {
				continue;
			}
			if ((await readFile(join(source, filename), 'utf8')) !== content) {
				throw new Error(`${pkg.name}: stale ${filename}`);
			}
		}
		const expected = assets.map(({ filename }) => filename);
		if (!textOnly) {
			const fonts = Object.entries(inventory.files);
			await forEachConcurrent(fonts, async ([filename, ref]) => {
				await readLocalObject(join(source, filename), ref);
			});
			expected.push(...Object.keys(inventory.files));
		}
		if (!isDeepStrictEqual(expected.sort(), await filesAt(source, textOnly))) {
			throw new Error(`Wrong package file set: ${source}`);
		}
	}
	return {
		verify,
		write,
		metadata,
		sourceModified: manifest.sourceModified,
		inventory,
		hash,
		artifact: inventory.artifact,
	};
}

// Select from verified text before fetching any binaries. The writer uses the
// same in-memory assets and checks each font against the selected inventory.
export async function reviewPackage(
	from: string,
	id: string,
	kind: (typeof kinds)[number],
) {
	const pkg = await readPackage(from, id, kind);
	await pkg?.verify(true);
	return pkg;
}

async function replayTree(
	from: string,
	output?: { out: string; offline: boolean },
) {
	const ids = await localIds(from);
	for (const id of ids) {
		for (const kind of kinds) {
			const result = await readPackage(from, id, kind);
			if (!result) {
				continue;
			}
			if (output) {
				await result.write(output);
				await writeAssets(join(output.out, 'inventory', kind), [
					{ filename: `${id}.json`, content: json(result.inventory) },
				]);
			} else {
				await result.verify(false);
			}
		}
	}
	return { families: ids.length };
}

export function verifyPackages(from: string) {
	return replayTree(from);
}

export function rebuildPackages(from: string, out: string, offline = false) {
	return stage(out, (temporary) =>
		replayTree(from, { out: temporary, offline }),
	);
}
