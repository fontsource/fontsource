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
		@use 'mixins' as fs;
		@use 'static/recursive/scss/metadata' as regular;
		@use 'variable/recursive/scss/metadata' as variable;
	`;
	const output = compileString(
		`${imports}
		@include fs.entrypoint(regular.$metadata, 'latin-400.css', $directory: 'fonts');
		@include fs.entrypoint(variable.$metadata, 'wght.css');
		@include fs.entrypoint(map.set(variable.$metadata, 'family', 'Already Variable'));
	`,
		{ loadPaths },
	);
	await expect(output.css).toMatchFileSnapshot(
		'./__snapshots__/entrypoints.css',
	);
	expect(() =>
		compileString(`${imports}@include fs.faces(variable.$metadata);`, {
			loadPaths,
		}),
	).toThrow('Fontsource v6 requires the entrypoint mixin');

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
		@use 'pkg:@fontsource-utils/scss' as fs;
		@use 'pkg:@fontsource-variable/recursive/scss' as font;
		@include fs.entrypoint(font.$metadata, 'wght.css');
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
