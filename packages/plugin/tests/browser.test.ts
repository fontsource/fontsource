import { join } from 'node:path';

import { writeFixture } from '@fontsource-utils/testing/files';
import { type Browser, chromium } from 'playwright-core';
import postcss from 'postcss';
import type { Manifest } from 'vite';
import { beforeAll, describe, expect, it } from 'vitest';

import postcssFonts from '../src/postcss.ts';
import viteFonts from '../src/vite.ts';
import { site } from './site.ts';

const css = 'body{font-family:Abel,sans-serif}';
const entry = { 'app.css': css, 'app.js': 'import "./app.css"' };
const html =
	'<!doctype html><script type="module" src="./app.js"></script><body>Abc</body>';

describe('browser delivery', { timeout: 20_000 }, () => {
	let browser: Browser;
	beforeAll(async () => {
		browser = await chromium.launch({ channel: 'chrome' });
		return () => browser.close();
	});

	// A fresh context prevents a previous page's cache from satisfying this one.
	// Let normal layout select the face: fonts.load() could hide broken CSS.
	async function visit(url: URL) {
		await using page = await browser.newPage();
		await page.route(
			(url) => url.hostname !== '127.0.0.1',
			(route) => route.abort(),
		);
		await page.goto(url.href);
		const { loaded, preload } = await page.evaluate(async () => {
			document.body.getBoundingClientRect();
			await document.fonts.ready;
			return {
				loaded: Array.from(document.fonts)
					.filter((face) => face.status === 'loaded')
					.map((face) => face.family),
				preload: document.querySelector<HTMLLinkElement>(
					'link[rel="preload"][as="font"]',
				)?.href,
			};
		});
		const fonts = (await page.requests())
			.filter((request) => request.resourceType() === 'font')
			.map((request) => request.url());
		expect(fonts, url.href).toHaveLength(1);
		expect(loaded, fonts[0]).toContain('Abel');
		const font = new URL(fonts[0]);
		expect(font.pathname).toMatch(/\.woff2$/);
		return { font, preload };
	}

	it('uses the same font for a production Vite page, its preload and a backend CSS link', async () => {
		const app = await site({ ...entry, 'index.html': html });
		await app.build({
			base: '/build/',
			build: {
				outDir: 'dist/build',
				assetsDir: 'web fonts (local) 100%20',
				manifest: true,
				rolldownOptions: {
					input: app.inputs('index.html', 'app.css'),
					// Exercise the literal %20 in font URLs only. Vite writes
					// JS and CSS paths verbatim into HTML.
					output: {
						entryFileNames: 'assets/[name]-[hash].js',
						assetFileNames: 'assets/[name]-[hash][extname]',
					},
				},
			},
			plugins: [viteFonts({ fonts: { Abel: { preload: true } } })],
		});
		const manifest: Manifest = JSON.parse(
			await app.read('build/.vite/manifest.json'),
		);
		await writeFixture(
			app.dist,
			'index.html',
			`<link rel="stylesheet" href="/build/${encodeURI(manifest['app.css'].file)}"><body>Abc</body>`,
		);
		const url = await app.preview();
		const production = await visit(new URL('build/', url));
		const backend = await visit(url);
		expect(production.font.pathname).toContain('100%2520/');
		expect(production.font.href).toBe(production.preload);
		expect(backend.font.href).toBe(production.font.href);
	});

	it('loads CSS imported by cross-origin development JS from the Vite server', async () => {
		const app = await site(entry);
		const backend = await app.preview();
		const { server, url: dev } = await app.server();
		server.config.server.origin = dev.origin;
		await writeFixture(
			app.dist,
			'index.html',
			`<script type="module" src="${dev}app.js"></script><body>Abc</body>`,
		);
		const { font } = await visit(backend);
		expect(font.origin).toBe(dev.origin);
		expect(font.pathname).toMatch(/^\/dev\//);
	});

	it('loads a library stylesheet rebundled by a consumer without Fontsource', async () => {
		const app = await site({
			'kit.js': 'import "./kit.css"',
			'kit.css': ':root{--text:16px Abel}body{font:normal var(--text)}',
			'index.html': html,
			'app.js': 'import "./kit/kit.css"',
		});
		await app.build({
			build: {
				outDir: 'kit',
				lib: {
					entry: join(app.root, 'kit.js'),
					formats: ['es'],
					fileName: 'kit',
				},
			},
			plugins: [viteFonts()],
		});
		await app.build();
		const url = await app.preview();
		const { font } = await visit(url);
		expect(font.origin).toBe(url.origin);
	});

	it('loads streamed PostCSS output under a static site prefix', async () => {
		const app = await site({
			'dist/blog/index.html':
				'<link rel="stylesheet" href="./css/site.css"><body>Abc</body>',
		});
		const result = await postcss([
			postcssFonts({
				cacheDir: app.cacheDir,
				outputDir: join(app.dist, 'blog/fonts'),
				publicPath: '/blog/fonts/',
			}),
		]).process(css, { from: undefined });
		await writeFixture(app.dist, 'blog/css/site.css', result.css);
		const url = new URL('blog/', await app.preview());
		const { font } = await visit(url);
		expect(font.pathname).toMatch(/^\/blog\/fonts\/abel-.*\.woff2$/);
	});
});
