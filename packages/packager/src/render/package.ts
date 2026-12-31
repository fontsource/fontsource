import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import type { FontBuildResult } from '@fontsource-utils/core';
import { renderCSSAssets } from '@fontsource-utils/core/css';
import {
	compareStrings,
	packageView,
	sha256,
} from '@fontsource-utils/formats/content';
import {
	describePackage,
	type PackageFamily,
	type PackageMetadata,
} from '@fontsource-utils/formats/package-metadata';
import { packageName } from '@fontsource-utils/formats/package-name';
import {
	matchesPackageScope,
	type PackageOutputManifest,
} from '@fontsource-utils/formats/package-output';
import type { PreparedArtifact } from '@fontsource-utils/formats/prepared-artifacts';

import { packageSass } from './sass.ts';

export const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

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

export const packageDescription = (name: string) =>
	`Self-host the ${name} font.`;

export interface PackageRecipe {
	// Presentation only. Keep the CSS family and pinned package view stable.
	displayName?: string;
	metadata: PackageMetadata;
	manifest: PackageOutputManifest;
	license: string;
	version?: string;
	publishHash?: string;
	artifact?: string;
}

export function packageText({
	metadata,
	displayName = metadata.family,
	manifest,
	license,
	version = '6.0.0',
	publishHash = '',
	artifact,
}: PackageRecipe) {
	const kind = metadata.variable ? 'variable' : 'static';
	const name = packageName(metadata.id, kind);
	const { family, variable, weights, styles: fontStyles, subsets } = metadata;
	const cssFamily =
		variable && !family.endsWith(' Variable') ? `${family} Variable` : family;
	const axes = [
		...new Set(
			manifest.faces.flatMap(
				(face) => face.axes?.map((axis) => axis.tag) ?? [],
			),
		),
	];
	const entries = Object.keys(manifest.entrypoints)
		.sort()
		.filter((file) =>
			variable ? file !== 'index.css' : /^\d+(-italic)?\.css$/.test(file),
		);
	const imports = ['.css', '-italic.css']
		.map((suffix) => {
			const preferred = `${variable ? 'wght' : '400'}${suffix}`;
			return entries.includes(preferred)
				? preferred
				: entries.find(
						(file) =>
							file.endsWith('-italic.css') === (suffix === '-italic.css'),
					);
		})
		.filter(Boolean);
	const npm = `https://www.npmjs.com/package/${name}`;
	const homepage = `https://fontsource.org/fonts/${metadata.id}`;
	const stats = `https://api.fontsource.org/v1/stats/${metadata.id}`;
	const badge = `https://img.shields.io/badge/dynamic/json?url=${encodeURIComponent(stats)}&query=%24.${kind}.npmDownload`;
	const defaults = new Set(
		manifest.entrypoints['index.css'].map((index) => {
			const face = manifest.faces[index];
			return [variable ? face.axisKey : face.weight, face.style]
				.filter(Boolean)
				.join(' ');
		}),
	);
	const readme = [
		`# Fontsource ${displayName}`,
		[
			`[![npm version](https://img.shields.io/npm/v/${name})](${npm})`,
			'[![Fontsource](https://img.shields.io/badge/fontsource-passing-brightgreen)](https://github.com/fontsource/fontsource)',
			`[![Monthly downloads](${badge}Monthly&label=downloads&suffix=%2Fmonth&color=brightgreen)](${stats})`,
			`[![Total downloads](${badge}Total&label=total%20downloads&color=brightgreen)](${stats})`,
		].join(' '),
		`Self-host [${displayName}](${homepage}) with the CSS and WOFF2 files in this package.`,
		'## Quick Installation',
		`\`\`\`sh\nnpm install ${name}\n\`\`\``,
		`Import the font in your app’s entry file${defaults.size === 1 ? ` (default: ${[...defaults][0]})` : ''}:`,
		`\`\`\`js\nimport '${name}';\n\`\`\``,
	];
	if (imports.length) {
		readme.push(
			`To choose a specific ${variable ? 'axis bundle' : 'weight'} or style instead, import the stylesheet you need:`,
			[
				'```js',
				...imports.map((file) => `import '${name}/${file}';`),
				'```',
			].join('\n'),
		);
	}
	readme.push(
		'Then use the font in your CSS:',
		`\`\`\`css\nbody {\n  font-family: ${JSON.stringify(cssFamily)};\n}\n\`\`\``,
		'## Supported variants',
		[
			`- Weights: ${weights.map((weight) => String(weight).replace(/^(\d+) (\d+)$/, '$1–$2')).join(', ')}`,
			`- Styles: ${fontStyles.join(', ')}`,
			`- Subsets: ${subsets.join(', ')}`,
			...(axes.length ? [`- Axes: ${axes.join(', ')}`] : []),
		].join('\n'),
		`See [all available variants](${homepage}) or read the [installation guide](https://fontsource.org/docs/getting-started/install).`,
		'## Licensing',
		`[License](./LICENSE): ${license}`,
	);
	if (metadata.attribution) {
		// Keep upstream notices literal, not executable Markdown.
		readme.push(metadata.attribution.replace(/^/gm, '    '));
	}
	readme.push(
		'## Other Notes',
		'Found a problem? [Open an issue](https://github.com/fontsource/font-files/issues) on GitHub.',
	);
	// Share one empty declaration, but never claim a missing stylesheet exists.
	const styles: Record<string, { types: string; default: string }> = {};
	for (const filename of Object.keys(manifest.entrypoints).sort()) {
		const target = { types: './index.d.css.ts', default: `./${filename}` };
		styles[`./${filename}`] = target;
		styles[`./${filename.slice(0, -4)}`] = target;
	}
	return [
		{ filename: 'index.d.css.ts', content: 'export {};\n' },
		{
			filename: 'scss/metadata.scss',
			content: packageSass(
				metadata.id,
				metadata.family,
				manifest,
				metadata.variable,
			),
		},
		{
			filename: 'package.json',
			content: json({
				name,
				version,
				description: packageDescription(displayName),
				license,
				keywords: [
					'fontsource',
					'font',
					'font family',
					...(metadata.provider === 'google' ? ['google fonts'] : []),
					metadata.id,
					family,
					'css',
					'sass',
					'front-end',
					'web',
					'typeface',
					...(variable ? ['variable'] : []),
				],
				homepage,
				bugs: { url: 'https://github.com/fontsource/font-files/issues' },
				repository: {
					type: 'git',
					url: 'https://github.com/fontsource/font-files.git',
					directory: `fonts/${metadata.provider}/${kind}/${metadata.id}`,
				},
				funding: 'https://github.com/sponsors/ayuhito',
				fontsource: packageView(metadata, manifest, artifact).hash,
				publishHash,
				main: 'index.css',
				types: 'index.d.css.ts',
				exports: {
					'.': { types: './index.d.css.ts', default: './index.css' },
					...styles,
					'./files/*': './files/*',
					'./LICENSE': './LICENSE',
					'./package.json': './package.json',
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

type PackageInput =
	| (PreparedArtifact & { css: FontBuildResult['css'] })
	| {
			metadata: PackageFamily & { displayName?: string };
			kind: PreparedArtifact['kind'];
			manifest: PackageOutputManifest;
			fonts: FontBuildResult['fonts'];
	  };

export async function writePackage(directory: string, input: PackageInput) {
	const { metadata: family, kind, manifest } = input;
	const prepared = 'artifact' in input;
	const artifact = prepared ? input.artifact : undefined;
	const styles = prepared ? input.css : renderStyles(manifest);
	const metadata = describePackage(family, manifest);
	assertPackageLicense(metadata, family.license.id, family.license.text);
	if (
		!matchesPackageScope(manifest, family.id, kind === 'variable') ||
		new Set(styles.map(({ filename }) => filename)).size !==
			Object.keys(manifest.entrypoints).length
	) {
		throw new Error(`${family.id}: invalid package output`);
	}
	for (const { filename, content } of styles) {
		assertStyleReferences(family.id, manifest, filename, content);
	}
	const binaries = prepared
		? input.files.filter((file) => file.path.endsWith('.woff2'))
		: input.fonts.map(({ filename, content }) => ({
				path: filename,
				sha256: sha256(content),
				size: content.byteLength,
			}));
	const files = Object.fromEntries(
		binaries
			.sort((a, b) => compareStrings(a.path, b.path))
			.map(({ path, sha256, size }) => [path, { sha256, size }]),
	);
	assertFontInventory(family.id, manifest, files);
	await writeAssets(directory, [
		...(prepared ? [] : input.fonts),
		...styles,
		{ filename: 'LICENSE', content: family.license.text },
		...packageText({
			displayName: family.displayName,
			metadata,
			manifest,
			license: family.license.id,
			artifact,
		}),
	]);
	// Pinned CSS can predate the installed renderer. Preserve its original digests.
	const css = prepared
		? Object.fromEntries(
				input.files
					.filter(({ path }) => path.endsWith('.css'))
					.map(({ path, sha256 }) => [path, sha256]),
			)
		: undefined;
	await writeAssets(join(directory, '../../inventory', kind), [
		{
			filename: `${family.id}.json`,
			content: json({
				displayName: family.displayName,
				artifact,
				metadata,
				manifest,
				files,
				css,
			}),
		},
	]);
}
