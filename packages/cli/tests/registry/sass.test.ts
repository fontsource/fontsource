import { cp, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { loadFontFixture } from '@fontsource-utils/font-fixtures';
import {
	abelFixture,
	mockPreparedRegistry,
	recursiveFixture,
} from '@fontsource-utils/registry/testing';
import { buildConsumer } from '@fontsource-utils/testing/consumer';
import { compileString, NodePackageImporter } from 'sass';
import { expect, it } from 'vitest';

import { cli } from '../../src/commands';
import { createCliWorkspace } from '../fixtures/registry';

it('keeps both color sources in a single Vite import', async () => {
	const root = await createCliWorkspace();
	await mockPreparedRegistry(
		root,
		abelFixture(loadFontFixture('color-square.ttf')),
	);
	const out = join(root, 'out');
	await cli('build', 'abel', '--out', out);
	const pkg = join(out, 'static/abel');
	await cp(pkg, join(root, 'node_modules/@fontsource/abel'), {
		recursive: true,
	});
	const { css, dist } = await buildConsumer(root, "import '@fontsource/abel';");
	const primary = 'abel-latin-400-normal.woff2';
	const svg = 'abel-latin-400-normal-svg.woff2';
	expect(css.toLowerCase().match(/tech\([^)]+\)/g)).toEqual([
		'tech(color-colrv1)',
		'tech(color-svg)',
	]);
	for (const file of [primary, svg]) {
		expect(css).toContain(`/assets/${file}`);
		expect(await readFile(join(dist, file))).toEqual(
			await readFile(join(pkg, 'files', file)),
		);
	}
});

it('escapes family names in generated Sass metadata', async () => {
	const root = await createCliWorkspace();
	const fixture = abelFixture();
	fixture.snapshot.families[0].family = "Abel's \\#{1 + 1}\rA\nB\fC";
	await mockPreparedRegistry(root, fixture);
	const out = join(root, 'out');
	await cli('build', 'abel', '--out', out);

	const metadata = await readFile(
		join(out, 'static/abel/scss/metadata.scss'),
		'utf8',
	);
	await expect(metadata).toMatchFileSnapshot(
		'./__snapshots__/metadata.scss.snap',
	);
});

it('compiles the generated static and variable Sass entrypoints from a real offline build', async () => {
	// Let Sass resolve the installed workspace mixins from the temporary app.
	const root = await createCliWorkspace(import.meta.dirname);
	await mockPreparedRegistry(root, recursiveFixture());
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

	const importer = new NodePackageImporter(import.meta.dirname);
	const imports = `
		@use 'sass:map';
		@use 'sass:list';
		@use 'pkg:@fontsource-utils/scss' as fs;
		@use 'static/recursive/scss/metadata' as regular;
		@use 'variable/recursive/scss/metadata' as variable;
	`;
	const compile = (body: string) =>
		compileString(imports + body, { loadPaths: [out], importers: [importer] })
			.css;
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
	const { dist, css } = await buildConsumer(
		root,
		`import '@fontsource/recursive'; import './app.scss';`,
	);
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
