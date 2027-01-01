import {
	chmod,
	copyFile,
	readdir,
	readFile,
	rm,
	stat,
	utimes,
	writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';

import { withFontContext } from '@fontsource-utils/core';
import { inspectFont } from '@fontsource-utils/core/inspection';
import { http, server } from '@fontsource-utils/testing/http';
import postcss from 'postcss';
import { expect, it, vi } from 'vitest';

import { collect, discover } from '../src/discover.ts';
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
.composite{font-family:var(--prefix) Sans, serif}
.ambiguous{--rest:var(--size) Medium Abel,serif;font:italic var(--rest)}
.fragment{--name:Abel;font:var(--size) Condensed var(--name)}
.invalid{--style:oblique;--bad:1s/var(--lh) Abel;font:var(--style) condensed var(--bad)}
.initial{font:var(--size) Condensed var(--registered,1rem Abel)}
.line{--lh:1.5;--name:Abel;font:16px/var(--lh) Local var(--name,1rem Abel)}`;
	const result = await render(css, {
		offline: true,
		include: ['Inter', 'Recursive Variable'],
		fonts: { Robotto: false, Recursive: false },
	});
	expect(result.css).toBe(css);
	expect(
		result.warnings().map(({ line, column, text }) => ({ line, column, text })),
	).toMatchSnapshot();
	expect(await readdir(root)).toEqual([]);
});

it('respects escaped names in author faces and decodes CSS family names', async () => {
	const { render } = await stylesheet();
	const owned = String.raw`@font-face{font-family:"A\62 el";src:local(Arial)}body{font-family:Abel}`;
	expect((await render(owned, { offline: true })).css).toBe(owned);
	const result = await render(
		String.raw`h1{font-family:\41 bel,sans-serif}p{font-family:"A\62 el"}`,
	);
	expect(result.css).toContain("font-family: 'Abel';");
	expect(result.css).toContain(String.raw`\41 bel, "abel fallback",sans-serif`);
});

it('follows whole font shorthands without changing shared content tokens', async () => {
	const { render } = await stylesheet();
	const shared = String.raw`:root{--label:"Abel";--text:var(--label)}body{font-family:var(--label)}body:before{content:var(\2d -text)}`;
	const { css } = await render(shared);
	expect(css).toContain(shared);
	expect(css).toContain("font-family: 'Abel';");
	const composite =
		':root{--prefix:Abel;--alias:var(--prefix)}a{font-family:var(--prefix)}b{font-family:var(--alias) Sans}';
	const mixed = await render(composite);
	expect(mixed.css).toContain(composite);
	expect(mixed.css).toContain("font-family: 'Abel';");
	const fragment =
		':root{--size:16px;--name:Abel}a{font-family:var(--name)}b{font:var(--size) Condensed var(--name)}';
	const split = await render(fragment);
	expect(split.css).toContain(fragment);
	expect(split.css).toContain("font-family: 'Abel';");
	const token =
		':root{--display:italic 16px/1.5 Abel,sans-serif;--alias:var(--display)}body{font:var(--alias)}';
	const result = await render(
		token +
			'h1{font:var(--title,xxx-large Abel,serif)}h2{font:calc(200 + 300) 20px Abel}h3{font:calc(200 + 300) 20px Abel}',
	);
	expect(result.css).toContain(
		'italic 16px/1.5 Abel, "abel fallback",sans-serif',
	);
	expect(result.css).toContain('xxx-large Abel, "abel fallback",serif');
	expect(result.css.match(/20px Abel, "abel fallback"/g)).toHaveLength(2);
});

it('explains invalid configuration before downloading any fonts', () => {
	// @ts-expect-error A misspelling must not silently allow network access.
	expect(() => fontsource({ offine: true })).toThrow(
		'Fontsource: Unsupported option: "offine". Did you mean "offline"?',
	);
	// @ts-expect-error Invalid PostCSS paths should fail before writing anything.
	expect(() => fontsource({ publicPath: false })).toThrow('publicPath');
	expect(() => fontsource({ outputDir: '' })).toThrow('outputDir');
	expect(() =>
		// @ts-expect-error Mixed-case package aliases still have Inter's axes.
		fontsource({ fonts: { 'inter Variable': { axes: { wdth: 90 } } } }),
	).toThrow('Available: opsz.');
	const errors = [
		{ Abel: { include: true } },
		{ Inter: { weight: [400] } },
		{ '0xProto': { styles: ['normal', 'italic'], weights: [700] } },
		{ Intre: {} },
		{ inter: { subsets: ['latn'] } },
		{ Inter: { weights: [50, 700] } },
		{ Inter: { axes: { wght: [400, 700] } } },
		{ Abel: { preload: true } },
		{ Inter: { features: ['ss1'] } },
	];
	for (const fonts of errors) {
		// JavaScript callers don't have the generated TypeScript constraints.
		// @ts-expect-error Exercise invalid plugin options.
		expect(() => fontsource({ fonts })).toThrowErrorMatchingSnapshot();
	}
});

it('only accepts Variable aliases for actual variable families', async () => {
	const { render } = await stylesheet();
	const unknown =
		'p{font-family:"Abel Variable"}b{font-family:"Avara Variable Variable"}';
	expect((await render(unknown, { offline: true })).css).toBe(unknown);
	expect(() => fontsource({ include: ['Abel Variable'] })).toThrow(
		'unknown family "Abel Variable"',
	);
	const { css } = await render(
		'h1{font-family:"Avara Variable"} h2{font-family:"Recursive Variable"}',
		{
			fallback: false,
			fonts: {
				'Avara Variable': { weights: [400], characters: '123' },
				Recursive: { characters: '123' },
			},
		},
	);
	expect(css).toContain("font-family: 'Avara Variable';");
	expect(css).toContain("font-family: 'Recursive Variable';");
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
	const file = (ext: string) =>
		join(dir, files.find((f) => f.endsWith(ext)) ?? '');
	const font = file('.woff2');
	const license = file('.txt');
	const bytes = await readFile(font);
	const text = await readFile(license);
	expect(bytes.toString('ascii', 0, 4)).toBe('wOF2');
	expect(text.toString()).toContain('SIL OPEN FONT LICENSE');
	await rm(join(root, 'dist'), { recursive: true });
	await rm(join(cacheDir, 'sources'), { recursive: true });
	const offline = { ...options, offline: true };
	expect((await render(css, offline)).css).toBe(result.css);
	expect((await readdir(dir)).sort()).toEqual(files);
	// CSS-only changes must not retrigger watchers, but a filename and
	// length alone don't prove that an existing asset is still correct.
	await utimes(font, 1, 1);
	await writeFile(license, Buffer.alloc(text.length));
	const normalized = await render(css, {
		...offline,
		fallback: false,
		fonts: { Abel: { metrics: 'normalize' } },
	});
	await expect(normalized.css).toMatchFileSnapshot(
		'./__snapshots__/normalized.css',
	);
	expect((await stat(font)).mtimeMs).toBe(1000);
	expect(await readFile(font)).toEqual(bytes);
	expect(await readFile(license)).toEqual(text);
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

it('rebuilds a misplaced CI cache entry from the verified source offline', async () => {
	const { render, cacheDir } = await stylesheet();
	const builds = join(cacheDir, 'builds');
	const run = (characters: string, offline = false) =>
		render('p{font-family:Abel}', {
			offline,
			fonts: { Abel: { characters } },
		});
	const letters = await run('abc');
	const [key] = await readdir(builds);
	const digits = await run('123', true);
	expect(digits.css).toContain('unicode-range: U+31-33');
	const other = (await readdir(builds)).find((name) => name !== key);
	await copyFile(join(builds, other ?? ''), join(builds, key));

	expect((await run('abc', true)).css).toBe(letters.css);
	await rm(join(cacheDir, 'sources'), { recursive: true });
	expect((await run('abc', true)).css).toBe(letters.css);
});

it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
	'allows a read-only cache offline but always requires writable output',
	async () => {
		const { render, cacheDir } = await stylesheet();
		const css = 'p{font-family:Abel}';
		const options = { fonts: { Abel: { characters: '123' } } };
		await render(css);
		const builds = join(cacheDir, 'builds');
		await chmod(builds, 0o555);
		try {
			expect((await render(css, { ...options, offline: true })).css).toContain(
				'unicode-range: U+31-33',
			);
			await expect(render(css, options)).rejects.toThrow(
				'Set cacheDir to a writable directory',
			);
			await expect(
				render(css, { offline: true, outputDir: builds }),
			).rejects.toThrow('EACCES');
		} finally {
			await chmod(builds, 0o755);
		}
	},
);

it('recovers missing measurements on a later offline build', async () => {
	const { cacheDir, render } = await stylesheet();
	vi.spyOn(metrics, 'measure').mockResolvedValueOnce(null);
	const css = 'body{font-family:Abel}';
	const initial = await render(css);
	expect(initial.css).toContain('url(fonts/abel-');
	expect(initial.css).not.toContain('ascent-override:');
	expect((await render(css, { offline: true })).css).toContain(
		'"abel fallback"',
	);
	const normalized = () =>
		render(css, { offline: true, fonts: { Abel: { metrics: 'normalize' } } });
	const recovered = await normalized();
	expect(recovered.css).toContain('ascent-override: 97.9492%');
	await rm(join(cacheDir, 'sources'), { recursive: true });
	expect((await normalized()).css).toBe(recovered.css);
});

it('distinguishes shorthand width from a composite family name', () => {
	const axes = (font: string) => {
		const sheet = collect(
			postcss.parse(
				`body{--style:oblique;--size:16px;--rest:1rem Recursive;--name:Abel;font:${font}}p{font-family:Recursive}`,
			),
		);
		return discover([sheet], new Map(), new Set(), vi.fn()).axes;
	};
	expect(axes('var(--style) condensed var(--rest)')).toEqual(
		new Set(['slnt', 'wdth']),
	);
	expect(axes('var(--size) Condensed var(--name)')).toEqual(new Set());
});

it('retains shorthand axes when the size and family come from a token or an override', async () => {
	const { render } = await stylesheet();
	for (const shorthand of [
		'oblique condensed 16px sans-serif;font-family:Recursive',
		'oblique condensed var(--rest)',
		'var(--style) condensed var(--rest)',
		'var(--style) condensed var(--alias);--alias:var(--rest),serif',
		'var(--style) condensed var(--rest,system-ui)',
		'var(--style) condensed var(--heading);--heading:1rem var(--family);--family:Recursive',
		'var(--style) small-caps condensed var(--missing, 1rem Recursive)',
		'oblique condensed var(--missing, 1rem Recursive)',
		'var(--style) var(--rest);font:var(--rest)',
		'var(--style) var(--missing, var(--rest))',
		'oblique 1rem/var(--line);font-family:Recursive',
		'oblique var(--size) Medium;font-family:Recursive',
	]) {
		const result = await render(
			`body{--style:oblique;--rest:1rem Recursive;--line:1.5 sans-serif;--size:16px;font:${shorthand}}`,
			{ fonts: { Recursive: { characters: '123' } } },
		);
		expect(result.css).toContain('font-style: oblique 0deg 15deg');
		expect(result.css.match(/Recursive, "recursive fallback"/g)).toHaveLength(
			1,
		);
	}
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
	const fetchSource = vi.fn();
	server.use(
		http.get('https://api.fontsource.org/v1/registry/sources/*', () => {
			fetchSource();
			if (fetchSource.mock.calls.length === 1) {
				return new Response(null, {
					status: 503,
					headers: { 'Retry-After': '0' },
				});
			}
			return undefined;
		}),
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
	server.use(
		http.get(
			'https://api.fontsource.org/v1/registry/sources/*',
			() => new Response('wrong font'),
		),
	);
	await expect(render(css)).rejects.toThrow(
		/Abel: Font source integrity mismatch/,
	);
	expect(await readdir(root)).toEqual([]);
});
