import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { z } from 'zod';

import {
	matchesOutput,
	PackageMetadataSchema,
} from '../../../api/shared/package-metadata.ts';
import {
	type PackageOutputManifest,
	PackageOutputSchema,
} from '../../../api/shared/package-output.ts';
import { preparedArtifactUrl } from '../../../api/shared/prepared-artifacts.ts';
import { IdSchema, Sha256Schema } from '../../../registry/views.ts';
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
	forEachInBatches,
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

export interface ReplayOptions {
	from: string;
	// Without a destination, verify the existing tree in place.
	out?: string;
	textOnly?: boolean;
	cache?: string;
	registryUrl?: string;
	offline?: boolean;
}

export async function info(root: string, id: string) {
	IdSchema.parse(id);
	const result: Record<string, z.infer<typeof PackageMetadataSchema>> = {};
	for (const kind of kinds) {
		const path = join(root, kind, id, 'metadata.json');
		if (await exists(path)) {
			result[kind] = PackageMetadataSchema.parse(await readJson(path));
		}
	}
	if (!Object.keys(result).length) {
		throw new Error(`Missing package ${id}`);
	}
	return result;
}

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
	return { source, index, metadata, manifest, pkg, inventory, license };
}

// Recreate text from the checked-in contract. No live registry metadata is consulted.
export async function replayPackage(
	id: string,
	kind: (typeof kinds)[number],
	options: ReplayOptions,
) {
	const { from, out, textOnly } = options;
	const input = await readPackage(from, id, kind);
	if (!input) {
		return;
	}
	const { source, index, metadata, manifest, pkg, inventory, license } = input;
	if (out && textOnly) {
		// Explicit render switches from frozen CSS to the installed processor.
		delete inventory.css;
	}
	const styles = inventory.css
		? await readPinnedStyles(source, manifest, inventory.css)
		: renderStyles(manifest);
	for (const { filename, content } of styles) {
		assertStyleReferences(pkg.name, manifest, filename, content);
	}
	const render = (publishHash = '') => [
		...packageText({ ...pkg, metadata, manifest, publishHash }),
		...styles,
		{ filename: 'LICENSE', content: license },
	];
	let assets = render(pkg.publishHash);
	const hash = packageContentHash(
		assets.map(({ filename, content }) => [filename, content]),
		inventory.files,
	);
	if (pkg.publishHash && pkg.publishHash !== hash) {
		if (!out) {
			throw new Error(`${pkg.name}: stale publishHash`);
		}
		// A template change creates a new proposal, not proof of publication.
		assets = render();
	}

	const fonts = textOnly ? [] : Object.entries(inventory.files);
	if (out) {
		const directory = join(out, kind, id);
		await writeAssets(directory, assets);
		await writeAssets(out, [{ filename: index, content: json(inventory) }]);
		await forEachInBatches(fonts, async ([filename, ref]) => {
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
					options.registryUrl ?? 'https://api.fontsource.org',
				);
				content = await readObject(ref, url, options);
			}
			await writeAssets(directory, [{ filename, content }]);
		});
	} else {
		// Verification must not repair missing files from the cache or network.
		for (const { filename, content } of assets) {
			if (inventory.css && filename.endsWith('.css')) {
				continue;
			}
			if ((await readFile(join(source, filename), 'utf8')) !== content) {
				throw new Error(`${pkg.name}: stale ${filename}`);
			}
		}
		await forEachInBatches(fonts, async ([filename, ref]) => {
			await readLocalObject(join(source, filename), ref);
		});
		const expected = [
			...assets.map(({ filename }) => filename),
			...fonts.map(([filename]) => filename),
		].sort();
		if (!isDeepStrictEqual(expected, await filesAt(source, !!textOnly))) {
			throw new Error(`Wrong package file set: ${source}`);
		}
	}
	return {
		metadata,
		sourceModified: manifest.sourceModified,
		hash,
		artifact: inventory.artifact,
		files: assets.length + fonts.length,
		css: Object.keys(manifest.entrypoints).length,
	};
}

export async function replay(
	ids: string[],
	{ out, ...options }: ReplayOptions,
) {
	const totals = { packages: 0, files: 0, css: 0 };
	const run = async (temporary?: string) => {
		for (const id of new Set(ids)) {
			IdSchema.parse(id);
			const before = totals.packages;
			for (const kind of kinds) {
				const result = await replayPackage(id, kind, {
					...options,
					out: temporary,
				});
				if (!result) {
					continue;
				}
				totals.packages++;
				totals.files += result.files;
				totals.css += result.css;
			}
			if (before === totals.packages) {
				throw new Error(`Missing package ${id}`);
			}
		}
	};
	if (out === undefined) {
		await run();
	} else {
		await stage(out, run);
	}
	return totals;
}
