import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { withFontContext } from '@fontsource-utils/core';
import { inspectFont } from '@fontsource-utils/core/inspection';
import { build, createLogger, createServer, type InlineConfig } from 'vite';
import { expect, it, vi } from 'vitest';

import fontsource from '../src/vite.ts';
import { project } from './fixtures.ts';

async function site(files: Record<string, string>) {
	const { root } = await project();
	for (const [name, content] of Object.entries(files)) {
		await writeFile(join(root, name), content);
	}
	const dist = join(root, 'dist');
	return {
		root,
		dist,
		read: (file: string) => readFile(join(dist, file), 'utf8'),
		build: (config: InlineConfig) =>
			build({
				root,
				configFile: false,
				envDir: false,
				logLevel: 'silent',
				base: './',
				...config,
			}),
	};
}

// Snapshot the links we own, not Vite's unrelated entry chunk hashes.
function links(html: string) {
	return html.match(/<link [^>]*fontsource\/[^>]+>/g) ?? [];
}

it('serves the latest dev stylesheet and keeps the previous font URL live during a late failure', async () => {
	const request = globalThis.fetch;
	const { root } = await site({
		'base.css': 'body{font-family:Abel}',
		'lazy.css': 'h1{font-family:Recursive}',
		'local.css':
			'@font-face{font-family:Abel;src:local(Abel)}@font-face{font-family:Recursive;src:local(Recursive)}',
	});
	const server = await createServer({
		root,
		base: '/nested/',
		configFile: false,
		envDir: false,
		logLevel: 'silent',
		server: { host: '127.0.0.1', port: 0, watch: null, ws: false },
		optimizeDeps: { noDiscovery: true },
		plugins: [fontsource()],
	});
	const delayed = Promise.withResolvers<Response>();
	try {
		await server.listen();
		const origin = server.resolvedUrls?.local[0];
		const get = async (path: string) => {
			const response = await request(new URL(path, origin), {
				headers: { accept: 'text/css' },
			});
			expect(response.status).toBe(200);
			return response;
		};
		async function sheet(file: string) {
			const css = await (await get(`${file}?direct`)).text();
			const imported = css.match(/@import url\("([^"]+)"\)/)?.[1];
			if (!imported) {
				throw new Error(css);
			}
			return (await get(imported)).text();
		}
		const initial = await sheet('base.css');
		const asset = initial.match(/url\(([^)]+\.woff2)\)/)?.[1] ?? '';
		const started = Promise.withResolvers<void>();
		vi.stubGlobal('fetch', () => {
			started.resolve();
			return delayed.promise;
		});
		const pending = sheet('lazy.css');
		await Promise.race([started.promise, pending]);
		expect(await sheet('local.css')).toBe('');
		delayed.resolve(new Response('corrupt'));
		expect(await pending).toBe('');
		const font = await get(asset);
		expect(font.headers.get('content-type')).toBe('font/woff2');
		expect(Buffer.from(await font.bytes()).toString('ascii', 0, 4)).toBe(
			'wOF2',
		);
	} finally {
		delayed.resolve(new Response(null, { status: 404 }));
		await server.close();
	}
});

it('includes a runtime-only family without requiring an imported stylesheet', async () => {
	const app = await site({
		'index.html': '<p style="font-family:Abel">Dynamic text</p>',
	});
	await app.build({
		plugins: [
			fontsource({ include: ['Abel'], fonts: { Abel: { weights: [400] } } }),
		],
	});
	const html = await app.read('index.html');
	expect(links(html)).toMatchSnapshot();
	const sheet = html.match(/href="([^"]+\.css)"/)?.[1] ?? '';
	expect(await app.read(sheet)).toContain("font-family: 'Abel'");
});

it('retains axes and features from separate modules and aligns both primary and local faces', async () => {
	const app = await site({
		'index.html': '<script type="module" src="./main.js"></script>',
		'main.js': 'import "./base.css"; import "./features.css";',
		'base.css': 'body{font:oblique 12deg condensed 1rem Recursive}',
		'features.css':
			':root{--alternates:"dlig"}.price{font-feature-settings:var(--alternates)}',
	});
	await app.build({
		build: { cssCodeSplit: false },
		plugins: [
			fontsource({
				fonts: {
					Recursive: { characters: '0123456789/', metrics: 'normalize' },
				},
			}),
		],
	});
	const html = await app.read('index.html');
	const sheet = html.match(/href="([^"]*fontsource\/[^"]+\.css)"/)?.[1] ?? '';
	const css = await app.read(sheet);
	await expect(css).toMatchFileSnapshot('./__snapshots__/vite-variable.css');
	const file = css.match(/url\(\.\/(.+?\.woff2)\)/)?.[1] ?? '';
	const bytes = await readFile(join(app.dist, 'assets/fontsource', file));
	const { features, axes } = await withFontContext((ctx) =>
		inspectFont(ctx, bytes),
	);
	expect(features.gsub).toContain('dlig');
	expect(axes.map((axis) => axis.tag)).toContain('slnt');
});

it('preloads only each entry’s static families regardless of CSS splitting', async () => {
	const app = await site({
		'one.html': '<script type="module" src="./one.js"></script>',
		'two.html': '<script type="module" src="./two.js"></script>',
		'one.js': 'import "./theme.css"; import "./one.css"; import("./lazy.css");',
		'two.js': 'import "./theme.css"; import "./two.css";',
		'theme.css': ':root{--brand: Abel;--price: Recursive}',
		'one.css': 'body{font-family:var(--brand)}',
		'two.css': 'body{font-family:var(--price)}',
		'lazy.css': 'aside{font-family:Recursive}',
	});
	async function output(cssCodeSplit: boolean) {
		await app.build({
			build: {
				cssCodeSplit,
				ssrManifest: true,
				manifest: true,
				rolldownOptions: {
					input: [join(app.root, 'one.html'), join(app.root, 'two.html')],
				},
			},
			plugins: [
				fontsource({
					fonts: {
						Abel: { preload: true },
						Recursive: { preload: true, characters: '123' },
					},
				}),
			],
		});
		const pages = [await app.read('one.html'), await app.read('two.html')];
		for (const html of pages) {
			const file = html.match(/href="([^"]+\.woff2)"/)?.[1] ?? '';
			expect(
				(await readFile(join(app.dist, file))).toString('ascii', 0, 4),
			).toBe('wOF2');
		}
		expect(await app.read('.vite/ssr-manifest.json')).not.toContain('.woff2');
		return pages.map(links);
	}
	const split = await output(true);
	expect(split).toMatchSnapshot();
	expect(await output(false)).toEqual(split);
});

it('emits matching self-hosted assets with both CSS transformers, skipping owned fonts and special imports', async () => {
	const app = await site({
		'index.html': '<script type="module" src="./main.js"></script>',
		'main.js': `import "./app.css"; import "./local.css"; import raw from "./special.css?raw"; import url from "./special.css?url"; import inline from "./special.css?inline";console.log(raw,url,inline);`,
		'special.css': '.raw{font-family:Roboto}',
		'app.css': 'h1{font-family:Inter}body{FONT-FAMILY:var(--brand),sans-serif}',
		'local.css':
			'@font-face{font-family:Inter;src:local(Inter)}:root{--brand:Abel}',
	});
	const reports: string[] = [];
	const logger = createLogger('silent');
	logger.info = (message) => {
		if (message.startsWith('Fontsource:')) {
			reports.push(message);
		}
	};
	async function output(
		transformer: 'postcss' | 'lightningcss',
		report: boolean,
	) {
		await app.build({
			base: '/nested/',
			css: { transformer },
			customLogger: logger,
			plugins: [fontsource({ report, fonts: { Abel: { preload: true } } })],
		});
		const files = (await readdir(join(app.dist, 'assets/fontsource'))).sort();
		const sheet = files.find((f) => f.endsWith('.css'));
		const css = await app.read(`assets/fontsource/${sheet}`);
		const styles = (await readdir(join(app.dist, 'assets'))).find((f) =>
			f.endsWith('.css'),
		);
		const entry = await app.read(`assets/${styles}`);
		const binding = css.match(/(--[\w-]+):\s*"Abel",\s*"abel fallback"/)?.[1];
		expect(entry).toContain(`var(${binding},`);
		expect(entry).not.toContain('inter fallback');
		return { files, css, links: links(await app.read('index.html')) };
	}
	const result = await output('postcss', true);
	await expect(result.css).toMatchFileSnapshot(
		'./__snapshots__/vite-static.css',
	);
	expect(await output('lightningcss', false)).toEqual(result);
	expect({
		files: result.files,
		links: result.links,
		reports,
	}).toMatchSnapshot();
});
