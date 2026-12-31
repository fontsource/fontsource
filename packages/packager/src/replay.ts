import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { sha256 } from '@fontsource-utils/formats/content';
import {
	type PackageKind,
	packageKinds,
} from '@fontsource-utils/formats/package-kinds';
import {
	matchesOutput,
	PackageMetadataSchema,
} from '@fontsource-utils/formats/package-metadata';
import { packageName } from '@fontsource-utils/formats/package-name';
import {
	type PackageOutputManifest,
	PackageOutputSchema,
} from '@fontsource-utils/formats/package-output';
import { preparedArtifactUrl } from '@fontsource-utils/formats/prepared-artifacts';
import { IdSchema, Sha256Schema } from '@fontsource-utils/formats/views';
import { forEachConcurrent } from '@fontsource-utils/registry/concurrency';
import { registryOrigin } from '@fontsource-utils/registry-client';
import { z } from 'zod';

import { packageContentHash } from './render/content.ts';
import {
	assertFontInventory,
	assertPackageLicense,
	assertStyleReferences,
	json,
	packageText,
	renderStyles,
	writeAssets,
} from './render/package.ts';
import {
	exists,
	readJson,
	readLocalObject,
	readObject,
	stage,
} from './storage.ts';

const Inventory = z.strictObject({
	displayName: z.string().min(1).optional(),
	metadata: PackageMetadataSchema,
	manifest: PackageOutputSchema,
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

async function localIds(root: string) {
	const ids = new Set<string>();
	for (const kind of packageKinds) {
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
		if (sha256(content) !== css[filename]) {
			throw new Error(`${filename}: artifact integrity mismatch`);
		}
		styles.push({ filename, content });
	}
	return styles;
}

async function readPackage(
	source: string,
	index: string,
	id: string,
	kind: PackageKind,
) {
	if (!(await exists(source))) {
		if (await exists(index)) {
			throw new Error(`Missing package ${source}`);
		}
		return;
	}
	const pkg = Package.parse(await readJson(join(source, 'package.json')));
	const inventory = Inventory.parse(await readJson(index));
	const { metadata, manifest } = inventory;
	const variable = kind === 'variable';
	if (
		metadata.id !== id ||
		pkg.name !== packageName(id, kind) ||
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
		...packageText({
			...pkg,
			displayName: inventory.displayName,
			metadata,
			manifest,
			artifact: inventory.artifact,
		}),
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

	async function write(options: { out: string; offline: boolean }) {
		const directory = join(options.out, kind, id);
		await writeAssets(directory, assets);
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
						registryOrigin,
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
		inventory,
	};
}

export async function verifyPackageText(
	source: string,
	index: string,
	id: string,
	kind: PackageKind,
) {
	const pkg = await readPackage(source, index, id, kind);
	await pkg?.verify(true);
	return pkg?.inventory.metadata;
}

async function replayTree(
	from: string,
	output?: { out: string; offline: boolean },
) {
	const ids = await localIds(from);
	for (const id of ids) {
		for (const kind of packageKinds) {
			const result = await readPackage(
				join(from, kind, id),
				join(from, 'inventory', kind, `${id}.json`),
				id,
				kind,
			);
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
