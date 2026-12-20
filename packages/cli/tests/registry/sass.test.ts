import {
	cp,
	mkdtemp,
	readdir,
	readFile,
	rm,
	writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { compileString, NodePackageImporter } from 'sass';
import { build } from 'vite';
import { expect, it, vi } from 'vitest';

import { mockPreparedRegistry } from '../../../registry/src/fixtures/prepared';
import { recursiveFixture } from '../../../registry/src/fixtures/recursive';
import { cli } from '../../src/commands';

it('compiles the generated static and variable Sass entrypoints from a real offline build', async ({
	onTestFinished,
}) => {
	const root = await mkdtemp(join(tmpdir(), 'fontsource-sass-'));
	onTestFinished(() => rm(root, { recursive: true, force: true }));
	vi.stubEnv('XDG_CACHE_HOME', root);
	const { source, snapshot } = recursiveFixture();
	await mockPreparedRegistry(root, source, snapshot);
	const out = join(root, 'out');
	await cli('build', 'recursive', '--out', out);

	const variableRoot = join(out, 'variable/recursive');
	const read = (file: string) => readFile(join(variableRoot, file), 'utf8');
	const { metadata, manifest } = JSON.parse(
		await readFile(join(out, 'inventory/variable/recursive.json'), 'utf8'),
	);
	expect({
		metadata,
		entrypoints: manifest.entrypoints,
		files: (await readdir(variableRoot, { recursive: true }))
			.map((file) => file.replaceAll('\\', '/'))
			.sort(),
		defaultCss: await read('index.css'),
	}).toMatchSnapshot();

	const loadPaths = [
		out,
		fileURLToPath(new URL('../../../scss/src/', import.meta.url)),
	];
	const imports = `
		@use 'sass:map';
		@use 'sass:list';
		@use 'mixins' as fs;
		@use 'static/recursive/scss/metadata' as regular;
		@use 'variable/recursive/scss/metadata' as variable;
	`;
	const compile = (body: string) =>
		compileString(imports + body, { loadPaths }).css;
	const output = compile(`
		@include fs.faces(regular.$metadata, $subsets: latin, $weights: 400, $directory: 'fonts');
		@include fs.faces(variable.$metadata, $axes: wght);
		@include fs.faces(map.set(variable.$metadata, 'family', 'Already Variable'));
	`);
	await expect(output).toMatchFileSnapshot('./__snapshots__/entrypoints.css');

	const callback = compile(`
		@include fs.generator(variable.$metadata, $axes: all, $subsets: latin, $family: 'Digits') using ($face) {
			@font-face {
				font-family: map.get($face, font-family);
				font-weight: list.nth(map.get($face, font-weight), 1) list.nth(map.get($face, font-weight), 2);
				src: list.nth(map.get($face, src), 1);
				unicode-range: map.get($face, unicode-range);
			}
		}
	`);
	expect(callback).toContain('font-family: "Digits"');
	expect(callback).toContain('font-weight: 300 1000');
	expect(callback).toContain(
		'recursive-latin-wght-normal.woff2") format("woff2-variations")',
	);
	expect(callback).toContain('unicode-range: U+30-39');
	expect(() =>
		compile('@include fs.faces(regular.$metadata, $formats: woff);'),
	).toThrow('WOFF2');
	expect(() =>
		compile('@include fs.faces(variable.$metadata, $axes: (wght, fake));'),
	).toThrow('fake');

	// Sass can compile while leaving ./files/ URLs relative to the application.
	// Exercise package exports and check the bytes that Vite actually emits.
	const modules = join(root, 'node_modules');
	await cp(
		join(out, 'static/recursive'),
		join(modules, '@fontsource/recursive'),
		{ recursive: true },
	);
	await cp(
		join(out, 'variable/recursive'),
		join(modules, '@fontsource-variable/recursive'),
		{ recursive: true },
	);
	const scss = join(modules, '@fontsource-utils/scss');
	await cp(
		join(import.meta.dirname, '../../../scss/package.json'),
		join(scss, 'package.json'),
	);
	await cp(join(import.meta.dirname, '../../../scss/src'), join(scss, 'src'), {
		recursive: true,
	});
	await writeFile(
		join(root, 'app.js'),
		`import '@fontsource/recursive'; import './app.scss';`,
	);
	await writeFile(
		join(root, 'app.scss'),
		`
		@use 'pkg:@fontsource-utils/scss' as fs with ($display: optional);
		@use 'pkg:@fontsource-variable/recursive/scss' as font;
		@include fs.faces(font.$metadata, $subsets: latin) {
			size-adjust: 105%;
		}
	`,
	);
	await build({
		root,
		configFile: false,
		logLevel: 'silent',
		css: {
			preprocessorOptions: {
				scss: { importers: [new NodePackageImporter(root)] },
			},
		},
		build: {
			assetsInlineLimit: 0,
			rolldownOptions: {
				input: join(root, 'app.js'),
				output: { assetFileNames: 'assets/[name][extname]' },
			},
		},
	});
	const dist = join(root, 'dist/assets');
	const css = await readFile(join(dist, 'app.css'), 'utf8');
	expect(css).toMatch(/size-adjust:\s*105%/);
	expect(css).toMatch(/font-display:\s*optional/);
	for (const [kind, target] of [
		['static', '400'],
		['variable', 'wght'],
	]) {
		const filename = `recursive-latin-${target}-normal.woff2`;
		expect(css).toContain(`/assets/${filename}`);
		expect(await readFile(join(dist, filename))).toEqual(
			await readFile(join(out, kind, 'recursive/files', filename)),
		);
	}
});
