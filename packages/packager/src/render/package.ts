import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import type { FontBuildResult } from '@fontsource-utils/core';
import { renderCSSAssets } from '@fontsource-utils/core/css';
import {
	describePackage,
	type PackageMetadata,
} from '@fontsource-utils/registry/package-metadata';
import {
	matchesPackageScope,
	type PackageOutputManifest,
	PackageOutputSchema,
} from '@fontsource-utils/registry/package-output';
import type { PreparedArtifact } from '@fontsource-utils/registry/prepared-artifacts';
import type { RegistryFamilyDetail } from '@fontsource-utils/registry/views';

import { packageSass } from './sass.ts';

export const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
export const digest = (value: Uint8Array | string) =>
	createHash('sha256').update(value).digest('hex');
export const packageName = (id: string, variable: boolean) =>
	`@fontsource${variable ? '-variable' : ''}/${id}`;

export function renderStyles(manifest: PackageOutputManifest) {
	return renderCSSAssets(manifest.family, manifest.faces, manifest.entrypoints);
}

// Catch the v5 fallback and truncated notices, not legal compliance. Never
// synthesize a copyright notice or repair license bytes in a package build.
export function assertPackageLicense(
	metadata: Pick<PackageMetadata, 'id' | 'provider'>,
	license: string,
	text: string,
) {
	if (!license.trim() || !text.trim()) {
		throw new Error(`Empty license for ${metadata.id}`);
	}
	const terms = text.toUpperCase().replace(/\s+/g, ' ');
	if (
		license === 'Apache-2.0' &&
		(!terms.includes('APACHE LICENSE') ||
			!terms.includes('VERSION 2.0') ||
			!terms.includes('GRANT OF COPYRIGHT LICENSE') ||
			!terms.includes('END OF TERMS AND CONDITIONS'))
	) {
		throw new Error(`${metadata.id}: incomplete Apache license`);
	}
	if (license !== 'OFL-1.1') {
		return;
	}
	if (
		(metadata.provider === 'google' || metadata.provider === 'google-icons') &&
		/^Google Inc\.\s+This Font Software is licensed under the SIL Open Font License/i.test(
			text.trimStart(),
		)
	) {
		throw new Error(`${metadata.id}: review legacy license attribution`);
	}
	if (
		!terms.includes('SIL OPEN FONT LICENSE') ||
		!terms.includes('PERMISSION IS HEREBY GRANTED') ||
		!terms.includes('TERMINATION') ||
		!terms.includes('THE FONT SOFTWARE IS PROVIDED')
	) {
		throw new Error(`${metadata.id}: incomplete OFL license`);
	}
}

// Check the actual package URLs, including their order. Pinned styles need not
// have the same formatting as the installed renderer.
export function assertStyleReferences(
	name: string,
	manifest: PackageOutputManifest,
	filename: string,
	css: string,
) {
	const expected = manifest.entrypoints[filename]?.flatMap((index) =>
		manifest.faces[index].sources.map((source) => `./files/${source.filename}`),
	);
	const urls = Array.from(
		css
			.replace(/\/\*[\s\S]*?\*\//g, '')
			.matchAll(/url\(\s*(['"]?)([^'"()\s]+)\1\s*\)/gi),
		([, , url]) => url,
	);
	if (!isDeepStrictEqual(expected, urls)) {
		throw new Error(`${name}: incorrect font references in ${filename}`);
	}
}

export function assertFontInventory(
	name: string,
	manifest: PackageOutputManifest,
	files: Record<string, unknown>,
) {
	const referenced = new Set(
		manifest.faces.flatMap((face) =>
			face.sources.map((source) => `files/${source.filename}`),
		),
	);
	if (!isDeepStrictEqual(referenced, new Set(Object.keys(files)))) {
		throw new Error(`Invalid font inventory ${name}`);
	}
}

export interface PackageRecipe {
	metadata: PackageMetadata;
	manifest: PackageOutputManifest;
	license: string;
	version?: string;
	publishHash?: string;
}

export function packageText({
	metadata,
	manifest,
	license,
	version = '6.0.0',
	publishHash = '',
}: PackageRecipe) {
	const name = packageName(metadata.id, metadata.variable);
	const readme = [
		`# ${metadata.family}`,
		`Self-host the ${metadata.family} font.`,
		`\`\`\`js\nimport '${name}';\n\`\`\``,
		`[License](./LICENSE): ${license}`,
	];
	if (metadata.attribution) {
		// Keep upstream notices literal, not executable Markdown.
		readme.push(metadata.attribution.replace(/^/gm, '    '));
	}
	// Share one empty declaration, but never claim a missing stylesheet exists.
	const styles: Record<string, { types: string; default: string }> = {};
	for (const filename of Object.keys(manifest.entrypoints).sort()) {
		const target = { types: './index.d.css.ts', default: `./${filename}` };
		styles[`./${filename}`] = target;
		styles[`./${filename.slice(0, -4)}`] = target;
	}
	return [
		{ filename: 'index.d.css.ts', content: 'export {};\n' },
		{ filename: 'metadata.json', content: json(metadata) },
		{
			filename: 'scss/metadata.scss',
			content: packageSass(
				metadata.id,
				metadata.family,
				manifest,
				metadata.variable,
			),
		},
		{ filename: 'manifest.json', content: json(manifest) },
		{
			filename: 'package.json',
			content: json({
				name,
				version,
				description: `Self-host the ${metadata.family} font.`,
				license: license,
				homepage: `https://fontsource.org/fonts/${metadata.id}`,
				repository: {
					type: 'git',
					url: 'https://github.com/fontsource/font-files.git',
				},
				funding: 'https://github.com/sponsors/ayuhito',
				publishHash,
				main: 'index.css',
				types: 'index.d.css.ts',
				exports: {
					'.': { types: './index.d.css.ts', default: './index.css' },
					...styles,
					'./files/*': './files/*',
					'./LICENSE': './LICENSE',
					'./package.json': './package.json',
					'./metadata.json': './metadata.json',
					'./manifest.json': './manifest.json',
					'./scss': './scss/metadata.scss',
					'./scss/*': './scss/*',
				},
			}),
		},
		{
			filename: 'README.md',
			content: `${readme.join('\n\n')}\n`,
		},
	];
}

export async function writeAssets(
	directory: string,
	assets: { filename: string; content: string | Uint8Array }[],
) {
	for (const asset of assets) {
		const path = join(directory, asset.filename);
		await mkdir(dirname(path), { recursive: true });
		await writeFile(path, asset.content);
	}
}

export async function writePackage(
	directory: string,
	family: RegistryFamilyDetail,
	result: FontBuildResult,
	variable: boolean,
	prepared?: Pick<PreparedArtifact, 'artifact' | 'files'> & {
		copyCss?: boolean;
	},
) {
	const manifest = PackageOutputSchema.parse({
		schemaVersion: 1,
		family: family.family,
		sourceModified: family.sourceModified,
		faces: result.faces,
		entrypoints: result.entrypoints,
	});
	const metadata = describePackage(family, manifest);
	assertPackageLicense(metadata, family.license.id, family.license.text);
	if (
		!matchesPackageScope(manifest, family.id, variable) ||
		new Set(result.css.map(({ filename }) => filename)).size !==
			Object.keys(manifest.entrypoints).length
	) {
		throw new Error(`${family.id}: invalid package output`);
	}
	for (const { filename, content } of result.css) {
		assertStyleReferences(family.id, manifest, filename, content);
	}
	const binaries =
		prepared?.files.filter((file) => file.path.endsWith('.woff2')) ??
		result.fonts.map(({ filename, content }) => ({
			path: filename,
			sha256: digest(content),
			size: content.byteLength,
		}));
	const files = Object.fromEntries(
		binaries
			.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
			.map(({ path, sha256, size }) => [path, { sha256, size }]),
	);
	assertFontInventory(family.id, manifest, files);
	await writeAssets(directory, [
		...result.fonts,
		...result.css,
		{ filename: 'LICENSE', content: family.license.text },
		...packageText({ metadata, manifest, license: family.license.id }),
	]);
	// A pinned artifact can predate the installed CSS renderer. Preserve its checksums
	// only for exact copies; a rendered proposal uses the current renderer instead.
	const css = prepared?.copyCss
		? Object.fromEntries(
				prepared.files
					.filter(({ path }) => path.endsWith('.css'))
					.map(({ path, sha256 }) => [path, sha256]),
			)
		: undefined;
	const kind = variable ? 'variable' : 'static';
	await writeAssets(join(directory, '../../inventory', kind), [
		{
			filename: `${family.id}.json`,
			content: json({ artifact: prepared?.artifact, files, css }),
		},
	]);
}
