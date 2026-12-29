import { readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { withFontContext } from '@fontsource-utils/core';
import { inspectFont } from '@fontsource-utils/core/inspection';
import { http, server as registry } from '@fontsource-utils/testing/http';
import { chromium } from 'playwright-core';
import {
	build,
	createLogger,
	createServer,
	type InlineConfig,
	type Manifest,
	preview,
} from 'vite';
import { expect, it } from 'vitest';

import fontsource from '../src/vite.ts';
import { project } from './fixtures.ts';

async function site(files: Record<string, string>) {
	const { root } = await project();
	for (const [name, content] of Object.entries(files)) {
		await writeFile(join(root, name), content);
	}
	const dist = join(root, 'dist');
	const config = {
		root,
		configFile: false,
		envDir: false,
		logLevel: 'silent',
	} as const;
	return {
		root,
		dist,
		inputs: (...paths: string[]) => paths.map((file) => join(root, file)),
		read: (file: string) => readFile(join(dist, file), 'utf8'),
		checkFont: (file: string, font: string) =>
			checkFont(join(dist, file), font),
		build: (options: InlineConfig) =>
			build({ ...config, base: './', ...options }),
		preview: () =>
			preview({ ...config, preview: { host: '127.0.0.1', port: 0 } }),
		server: (base: string, origin?: string) =>
			createServer({
				...config,
				base,
				build: { assetsDir: 'web fonts (local) 100%20' },
				server: {
					host: '127.0.0.1',
					port: 0,
					watch: null,
					ws: false,
					cors: origin ? { origin } : undefined,
				},
				optimizeDeps: { noDiscovery: true },
				plugins: [fontsource()],
			}),
	};
}

// Snapshot the links we own, not Vite's unrelated entry chunk hashes.
// Keep requests to the local Vite server outside the registry fixture.
const request = globalThis.fetch;

function links(html: string) {
	return html.match(/<link [^>]*fontsource\/[^>]+>/g) ?? [];
}

it('serves the latest dev stylesheet and keeps the previous font URL live during a late failure', async () => {
	const app = await site({
		'base.css': 'body{font-family:Abel}',
		'lazy.css': 'h1{font-family:Recursive}',
		'local.css':
			'@font-face{font-family:Abel;src:local(Abel)}@font-face{font-family:Recursive;src:local(Recursive)}',
	});
	const server = await app.server('/nested/');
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
		registry.use(
			http.get('https://api.fontsource.org/v1/registry/sources/*', () => {
				started.resolve();
				return delayed.promise;
			}),
		);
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

it('makes CSS entry URLs self-sufficient and changes their hash with the font selection', async () => {
	const app = await site({
		'site.css': 'body{font-family:var(--family)} h1{font-family:Inter}',
		'theme.css': '.theme{color:red}',
	});
	async function output(
		characters: string,
		transformer: 'postcss' | 'lightningcss',
	) {
		await app.build({
			css: { transformer },
			build: {
				manifest: true,
				rolldownOptions: {
					input: app.inputs('site.css', 'theme.css'),
					output: { assetFileNames: 'styles/nested/[name]-[hash][extname]' },
				},
			},
			plugins: [
				fontsource({ fonts: { Abel: { characters } } }),
				{
					name: 'theme',
					transform(code, id) {
						if (id.endsWith('theme.css')) {
							return `${code}\n:root{--family:Abel}@font-face{font-family:Inter;src:local(Inter)}`;
						}
						return undefined;
					},
				},
			],
		});
		const manifest: Manifest = JSON.parse(
			await app.read('.vite/manifest.json'),
		);
		const path = manifest['site.css'].file;
		const css = await app.checkFont(path, 'abel');
		expect(css).not.toContain('@import');
		const theme = await app.read(manifest['theme.css'].file);
		expect(theme).toContain('.theme');
		expect(theme).not.toContain('.woff2');
		return path;
	}
	const latin = await output('abcd', 'postcss');
	expect(await output('0123', 'postcss')).not.toBe(latin);
	await output('abcd', 'lightningcss');
});

async function checkFont(path: string, font: string) {
	const css = await readFile(path, 'utf8');
	const urls = [...css.matchAll(/url\(["']?([^"')]+\.woff2)/g)];
	expect(urls).toHaveLength(1);
	const url = urls[0][1];
	const resolved = new URL(url, pathToFileURL(path));
	expect(resolved.pathname).toContain(`/assets/fontsource/${font}-`);
	const bytes = await readFile(resolved);
	expect(bytes.toString('ascii', 0, 4)).toBe('wOF2');
	return css;
}

it('ships the library stylesheet with its own faces and relocatable WOFF2 URLs', async () => {
	const app = await site({
		'kit.js':
			'import "./tokens.css"; import "./button.css"; export const kit = true',
		'tokens.css': ':root{--font:Abel}',
		'button.css': 'button{font-family:var(--font),sans-serif}',
	});
	async function output(characters: string, nested = false) {
		await app.build({
			base: nested ? './' : '/',
			build: {
				lib: {
					entry: join(app.root, 'kit.js'),
					name: 'Kit',
					cssFileName: 'theme',
					fileName: 'kit',
				},
				rolldownOptions: nested
					? { output: { assetFileNames: 'styles/ui/[name]-[hash][extname]' } }
					: undefined,
			},
			plugins: [fontsource({ fonts: { Abel: { characters } } })],
		});
		const files = await readdir(app.dist, { recursive: true });
		const styles = files.filter((name) => name.endsWith('.css'));
		expect(styles).toHaveLength(1);
		const path = styles[0];
		const css = await app.checkFont(path, 'abel');
		expect(css).toContain('button');
		expect(css).toContain('abel fallback');
		return path;
	}
	expect(await output('abcd')).toBe('theme.css');
	const one = await output('abcd', true);
	expect(await output('0123', true)).not.toBe(one);
});

it('matches font preloads to the CSS URL returned by Vite', async () => {
	const app = await site({
		'index.html': '<link rel="stylesheet" href="./app.css">',
		'app.css': 'body{font-family:Abel}',
	});
	await app.build({
		base: '/',
		experimental: {
			renderBuiltUrl(name, { hostType }) {
				if (hostType === 'css' && name.endsWith('.woff2')) {
					return `https://static.example/${name}`;
				}
				return undefined;
			},
		},
		plugins: [fontsource({ fonts: { Abel: { preload: true } } })],
	});
	const html = await app.read('index.html');
	const url = html.match(
		/href="(https:\/\/static\.example\/[^"]+\.woff2)"/,
	)?.[1];
	expect(url).toBeDefined();
	const style = html.match(/href="\/([^"]+\.css)"/)?.[1] ?? '';
	expect(await app.read(style)).toContain(url);
});

it('skips fonts and author faces in tree-shaken modules before any download', async () => {
	const app = await site({
		'package.json': '{"sideEffects":false}',
		'entry.js':
			'import "./live.css"; import { unused } from "./unused.js"; console.log("live")',
		'live.css': 'main{font-family:Abel}',
		'unused.js': 'import "./unused.css"; export const unused=true',
		'unused.css':
			'@font-face{font-family:Abel;src:local(Arial)} aside{font-family:Roboto}',
	});
	await app.build({
		build: { rolldownOptions: { input: join(app.root, 'entry.js') } },
		plugins: [fontsource()],
	});
	const assets = await readdir(join(app.dist, 'assets/fontsource'));
	expect(assets.filter((name) => name.endsWith('.woff2'))).toEqual([
		expect.stringMatching(/^abel-/),
	]);
});

it('keeps split library entries independent', async () => {
	const app = await site({
		'button.js': 'import "./button.css"; export const button = true',
		'button.css': 'button{font-family:Abel}',
		'code.js': 'import "./code.css"; export const code = true',
		'code.css': 'code{font-family:Recursive}',
	});
	await app.build({
		base: '/',
		build: {
			lib: {
				entry: {
					button: join(app.root, 'button.js'),
					code: join(app.root, 'code.js'),
				},
				formats: ['es'],
			},
			cssCodeSplit: true,
			rolldownOptions: { output: { assetFileNames: 'css/[name][extname]' } },
		},
		plugins: [fontsource({ fonts: { Recursive: { subsets: ['latin'] } } })],
	});
	expect(await app.checkFont('css/button.css', 'abel')).toContain('button{');
	expect(await app.checkFont('css/code.css', 'recursive')).toContain('code{');
});

// GitHub's Ubuntu runners include Chrome. No browser download in a package install.
it.runIf(process.env.CI || process.env.FONTSOURCE_BROWSER)(
	'loads the actual font through a backend CSS link and cross-origin Vite development JS',
	async ({ onTestFinished }) => {
		const app = await site({
			'app.css': 'body{font-family:Abel,sans-serif}',
			'app.js': 'import "./app.css"',
			'index.html': '<script type="module" src="./app.js"></script>',
		});
		await app.build({
			base: '/build/',
			build: {
				outDir: 'dist/build',
				assetsDir: 'web fonts (local) 100%20',
				manifest: true,
				rolldownOptions: {
					input: app.inputs('index.html', 'app.css'),
				},
			},
			plugins: [fontsource({ fonts: { Abel: { preload: true } } })],
		});
		const preload = (await app.read('build/index.html')).match(
			/rel="preload"[^>]+href="([^"]+\.woff2)"/,
		)?.[1];
		const manifest: Manifest = JSON.parse(
			await app.read('build/.vite/manifest.json'),
		);
		const backend = await app.preview();
		onTestFinished(() => backend.close());
		const appOrigin = new URL(backend.resolvedUrls?.local[0] ?? '').origin;
		const browser = await chromium.launch({ channel: 'chrome' });
		onTestFinished(() => browser.close());
		const page = await browser.newPage();
		async function loaded(name: string, html: string) {
			await writeFile(join(app.dist, name), `${html}<body>Abc</body>`);
			await page.goto(`${appOrigin}/${name}`);
			return page.evaluate(async () => {
				await document.fonts.ready;
				return (await document.fonts.load('16px Abel', 'Abc')).map(
					(face) => face.status,
				);
			});
		}
		const fonts: string[] = [];
		page.on('request', (request) => {
			if (request.url().endsWith('.woff2')) {
				fonts.push(request.url());
			}
		});
		expect(
			await loaded(
				'production.html',
				`<link rel="stylesheet" href="/build/${encodeURI(manifest['app.css'].file)}">`,
			),
		).toEqual(['loaded']);
		expect(fonts).toEqual([new URL(preload ?? '', appOrigin).href]);
		const server = await app.server('/dev/', appOrigin);
		onTestFinished(() => server.close());
		await server.listen();
		const url = new URL(server.resolvedUrls?.local[0] ?? '');
		server.config.server.origin = url.origin;
		expect(
			await loaded(
				'development.html',
				`<script type="module" src="${url}app.js"></script>`,
			),
		).toEqual(['loaded']);
	},
	20000,
);

it('links generated faces for an HTML style block without an external CSS chunk', async () => {
	const app = await site({
		'index.html': '<style>body{font-family:Abel}</style><p>Text</p>',
	});
	await app.build({ plugins: [fontsource()] });
	const html = await app.read('index.html');
	const path = html.match(/href="([^"]+\.css)"/)?.[1] ?? '';
	expect(path).toContain('fontsource/');
	expect(await app.read(path)).toContain("font-family: 'Abel'");
});

it('resolves shorthand tokens across modules without adding fallbacks to shared text', async () => {
	const app = await site({
		'index.html': '<script type="module" src="./app.js"></script>',
		'app.js': 'import "./tokens.css";import "./app.css";import "./label.css";',
		'tokens.css': ':root{--heading:italic 1rem Abel;--text:"Recursive"}',
		'app.css': 'h1{font:var(--heading)}p{font-family:var(--text)}',
		'label.css': String.raw`aside:before{content:var(\2d -text)}`,
	});
	await app.build({ build: { cssMinify: false }, plugins: [fontsource()] });
	const html = await app.read('index.html');
	const sheet = html.match(/href="([^"]+\.css)"/)?.[1] ?? '';
	const css = await app.read(sheet);
	expect(css).toContain("font-family: 'Abel';");
	expect(css).toContain('"abel fallback"');
	expect(css).toContain("font-family: 'Recursive';");
	expect(css).not.toContain('recursive fallback');
});

it('puts runtime fonts directly in entry CSS, not the lazy stylesheet', async () => {
	const app = await site({
		'index.html': '<script type="module" src="./app.js"></script>',
		'app.js': 'import "./app.css"; import("./lazy.css");',
		'app.css': 'body{color:blue}',
		'lazy.css': 'code{font-family:Recursive}',
		'editor.css': 'aside{color:red}',
	});
	await app.build({
		build: {
			manifest: true,
			rolldownOptions: {
				input: app.inputs('index.html', 'editor.css'),
			},
		},
		plugins: [
			fontsource({
				include: ['Abel'],
				fonts: { Recursive: { characters: '0123' } },
			}),
		],
	});
	const manifest: Manifest = JSON.parse(await app.read('.vite/manifest.json'));
	const styles = manifest['index.html'].css;
	if (!styles?.length) {
		throw new Error('Missing entry styles');
	}
	for (const file of [manifest['editor.css'].file, ...styles]) {
		expect(await app.checkFont(file, 'abel')).not.toContain('@import');
	}
	await app.checkFont(manifest['lazy.css'].file, 'recursive');
});

it('keeps runtime fonts available when Vite drops scoped styles and the remaining CSS is lazy', async () => {
	const app = await site({
		'index.html': '<script type="module" src="./app.js"></script>',
		'app.js':
			'import "./scoped.css"; export const unused = 1; import("./lazy.css");',
		'scoped.css': 'aside{color:red}',
		'lazy.css': 'code{font-family:Recursive}',
	});
	await app.build({
		build: { manifest: true },
		plugins: [
			fontsource({
				include: ['Abel'],
				fonts: { Recursive: { characters: '0123' } },
			}),
			{
				name: 'scope',
				transform(code, id) {
					if (id.endsWith('scoped.css')) {
						return {
							code,
							meta: {
								vite: { cssScopeTo: [join(app.root, 'app.js'), 'unused'] },
							},
						};
					}
					return undefined;
				},
			},
		],
	});
	const html = await app.read('index.html');
	const path = html.match(/href="([^"]+\.css)"/)?.[1] ?? '';
	expect(path).toContain('fontsource/');
	await app.checkFont(path, 'abel');
	const manifest: Manifest = JSON.parse(await app.read('.vite/manifest.json'));
	await app.checkFont(manifest['lazy.css'].file, 'recursive');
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
		build: { cssCodeSplit: false, cssMinify: false },
		plugins: [
			fontsource({
				fonts: {
					Recursive: { characters: '0123456789/', metrics: 'normalize' },
				},
			}),
		],
	});
	const html = await app.read('index.html');
	const sheet = html.match(/href="([^"]+\.css)"/)?.[1] ?? '';
	const css = await app.read(sheet);
	await expect(css).toMatchFileSnapshot('./__snapshots__/vite-variable.css');
	const file = css.match(/url\(["']?([^"')]+\.woff2)/)?.[1] ?? '';
	const bytes = await readFile(join(app.dist, dirname(sheet), file));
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
					input: app.inputs('one.html', 'two.html'),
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
		report = true,
	) {
		await app.build({
			base: '/nested/',
			css: { transformer },
			customLogger: logger,
			build: { cssMinify: false },
			plugins: [fontsource({ report, fonts: { Abel: { preload: true } } })],
		});
		const files = (await readdir(join(app.dist, 'assets/fontsource'))).sort();
		expect(files.some((file) => file.endsWith('.css'))).toBe(false);
		const styles = (await readdir(join(app.dist, 'assets'))).find((f) =>
			f.endsWith('.css'),
		);
		const entry = await app.read(`assets/${styles}`);
		const binding = entry.match(/(--[\w-]+):\s*"Abel",\s*"abel fallback"/)?.[1];
		expect(entry).toContain(`var(${binding},`);
		expect(entry).not.toContain('inter fallback');
		return { files, css: entry, links: links(await app.read('index.html')) };
	}
	const result = await output('postcss');
	await expect(result.css).toMatchFileSnapshot(
		'./__snapshots__/vite-static.css',
	);
	const lightning = await output('lightningcss', false);
	expect(lightning.files).toEqual(result.files);
	expect(lightning.links).toEqual(result.links);
	await output('postcss');
	expect({
		files: result.files,
		links: result.links,
		reports,
	}).toMatchSnapshot();
});
