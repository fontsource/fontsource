import { readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';

import { withFontContext } from '@fontsource-utils/core';
import { inspectFont } from '@fontsource-utils/core/inspection';
import postcss from 'postcss';
import { expect, it, vi } from 'vitest';

import * as metrics from '../src/metrics.ts';
import fontsource, { type PostCSSOptions } from '../src/postcss.ts';
import { project } from './fixtures.ts';

async function stylesheet() {
	const { root, cacheDir } = await project();
	function render(css: string, options: PostCSSOptions = {}) {
		return postcss([fontsource({ cacheDir, ...options })]).process(css, {
			from: join(root, 'src/theme.css'),
			to: join(root, 'dist/css/site.css'),
		});
	}
	return { root, cacheDir, render };
}

it('preserves owned faces, system stacks and unused tokens and only suggests a likely typo', async () => {
	const { root, render } = await stylesheet();
	const css = `@font-face{font-family:Inter;src:url(brand.woff2)}
@font-face{font-family:Interr;src:local(Interr)}
body{font-family:Inter,serif}
.system{font-family:system-ui,Roboto,"Noto Sans",sans-serif}
.brand{font-family:"Private Brand",Abel}
:root{--font-label:"Recursive";--unused:Robooto}
span:before{content:var(--font-label) "Abel"}
h1{font-family:Intre,sans-serif}
h2{font-family:Interr}p{font-family:Robotto}
:root{--size:16px;--secondary:Private;--prefix:Abel}
.label{font:var(--size) system-ui, var(--secondary) Abel, serif}
.composite{font-family:var(--prefix) Sans, serif}`;
	const result = await render(css, {
		offline: true,
		include: ['Inter'],
		fonts: { Robotto: false },
	});
	expect(result.css).toBe(css);
	expect(
		result.warnings().map(({ line, column, text }) => ({ line, column, text })),
	).toMatchSnapshot();
	expect(await readdir(root)).toEqual([]);
});

it('explains invalid configuration before downloading any fonts', () => {
	const errors = [
		{ Abel: { include: 'false' } },
		{ Inter: { weight: [400] } },
		{ '0xProto': { styles: ['normal', 'italic'], weights: [700] } },
		{ Intre: {} },
		{ inter: { subsets: ['latn'] } },
		{ Inter: { weights: [50, 700] } },
		{ Inter: { weights: [400], axes: { wght: 500 } } },
	];
	for (const fonts of errors) {
		// JavaScript callers don't have the generated TypeScript constraints.
		// @ts-expect-error Exercise invalid plugin options.
		expect(() => fontsource({ fonts })).toThrowErrorMatchingSnapshot();
	}
});

it('emits relative URLs and licenses and can normalize the same binaries offline', async () => {
	const { root, cacheDir, render } = await stylesheet();
	const css = `:root { --brand: "Abel", sans-serif }
body { font-family: var(--brand) }
h1 { font: bold var(--size,2em)/var(--leading,1) Abel,serif }
p { font-family: var(--heading, Abel),serif }`;
	const options = { outputDir: '../font files', display: 'fallback' } as const;
	const result = await render(css, options);
	await expect(result.css).toMatchFileSnapshot('./__snapshots__/postcss.css');
	const dir = join(root, 'dist/font files');
	const files = await readdir(dir);
	expect(files.sort()).toMatchSnapshot();
	const read = (ext: string) =>
		readFile(join(dir, files.find((f) => f.endsWith(ext)) ?? ''));
	const bytes = await read('.woff2');
	expect(bytes.toString('ascii', 0, 4)).toBe('wOF2');
	expect((await read('.txt')).toString()).toContain('SIL OPEN FONT LICENSE');
	await rm(join(root, 'dist'), { recursive: true });
	await rm(join(cacheDir, 'sources'), { recursive: true });
	const offline = { ...options, offline: true };
	expect((await render(css, offline)).css).toBe(result.css);
	expect((await readdir(dir)).sort()).toEqual(files);
	const normalized = await render(css, {
		...offline,
		fallback: false,
		fonts: { Abel: { metrics: 'normalize' } },
	});
	await expect(normalized.css).toMatchFileSnapshot(
		'./__snapshots__/normalized.css',
	);
	expect(await read('.woff2')).toEqual(bytes);
});

it('resolves streamed CSS assets from the working directory unless given a public URL', async () => {
	const { root, cacheDir } = await project();
	vi.spyOn(process, 'cwd').mockReturnValue(root);
	const run = (options: PostCSSOptions) =>
		postcss([fontsource({ cacheDir, ...options })]).process(
			'body{font-family:Abel}',
			{ from: undefined },
		);
	const { css } = await run({});
	const files = await readdir(join(root, 'fonts'));
	const name = files.find((file) => file.endsWith('.woff2'));
	expect(css).toContain(`url(fonts/${name})`);
	expect(files.some((file) => file.endsWith('.txt'))).toBe(true);
	const site = await run({
		outputDir: 'public/assets',
		publicPath: '/blog/assets/',
	});
	expect(site.css).toContain(`url(/blog/assets/${name})`);
	expect((await readdir(join(root, 'public/assets'))).sort()).toEqual(
		files.sort(),
	);
});

it('recovers missing measurements on a later offline build', async () => {
	const { cacheDir, render } = await stylesheet();
	vi.spyOn(metrics, 'measure').mockResolvedValueOnce(null);
	const css = 'body{font-family:Abel}';
	const initial = await render(css);
	expect(initial.css).toContain('url(fonts/abel-');
	expect(initial.css).not.toContain('ascent-override:');
	const normalized = () =>
		render(css, { offline: true, fonts: { Abel: { metrics: 'normalize' } } });
	const recovered = await normalized();
	expect(recovered.css).toContain('ascent-override: 97.9492%');
	await rm(join(cacheDir, 'sources'), { recursive: true });
	expect((await normalized()).css).toBe(recovered.css);
});

it('retains requested layout features and narrows the actual WOFF2', async () => {
	const { render, root } = await stylesheet();
	async function output(feature: string) {
		const { css } = await render(
			`:root { --font-sans: Recursive, monospace }
body { font-family: var(--font-sans) }
.price { font-variant-ligatures: ${feature} }`,
			{
				fonts: {
					Recursive: { weights: [700, 400, 500], characters: '0123456789/' },
				},
			},
		);
		const url = css.match(/url\((fonts\/.+?\.woff2)\)/)?.[1] ?? '';
		const bytes = await readFile(join(root, 'dist/css', url));
		const { axes, coverage, features } = await withFontContext((ctx) =>
			inspectFont(ctx, bytes),
		);
		return {
			css,
			axes,
			coverage: [...coverage.ranges()],
			discretionary: features.gsub.includes('dlig'),
		};
	}
	const normal = await output('normal');
	expect(normal.discretionary).toBe(false);
	const { css, ...font } = await output('DISCRETIONARY-LIGATURES');
	await expect(css).toMatchFileSnapshot('./__snapshots__/features.css');
	expect(font).toMatchSnapshot();
});

it('retries a transient failure once for two concurrent outputs sharing a source', async () => {
	const { render } = await stylesheet();
	const fetchSource = vi
		.spyOn(globalThis, 'fetch')
		.mockResolvedValueOnce(
			new Response(null, { status: 503, headers: { 'Retry-After': '0' } }),
		);
	const run = (characters: string) =>
		render('p{font-family:Abel}', { fonts: { Abel: { characters } } });
	const [a, b] = await Promise.all([run('abc'), run('123')]);
	expect(a.css).toContain('unicode-range: U+61-63');
	expect(b.css).toContain('unicode-range: U+31-33');
	expect(fetchSource).toHaveBeenCalledTimes(2);
});

it('rejects missing offline sources and corrupted downloads before emitting assets', async () => {
	const { render, root } = await stylesheet();
	const css = 'body{font-family:Abel}';
	await expect(render(css, { offline: true })).rejects.toThrow(
		/Abel: .*offline: false/,
	);
	vi.stubGlobal('fetch', async () => new Response('wrong font'));
	await expect(render(css)).rejects.toThrow(
		/Abel: Font source integrity mismatch/,
	);
	expect(await readdir(root)).toEqual([]);
});
