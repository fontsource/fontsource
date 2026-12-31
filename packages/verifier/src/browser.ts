import type { Browser } from 'playwright';

import type { Bundle } from './build.ts';

export async function render(browser: Browser, bundle: Bundle) {
	const { assets, css, family, original, text } = bundle;
	await using page = await browser.newPage({
		viewport: { width: 540, height: 288 },
	});
	const downloads: string[] = [];
	await page.route('**/*', async (route) => {
		const { origin, pathname } = new URL(route.request().url());
		if (origin !== 'https://fonts.test') {
			return route.abort();
		}
		if (pathname === '/') {
			return route.fulfill({
				contentType: 'text/html',
				body: '<!doctype html><meta charset=utf-8><link rel="stylesheet" href="/assets/app.css"><body>',
			});
		}
		if (pathname === '/assets/app.css') {
			return route.fulfill({ contentType: 'text/css', body: css });
		}
		if (pathname === '/original') {
			return route.fulfill({ contentType: 'font/ttf', body: original });
		}
		if (!pathname.startsWith('/assets/')) {
			return route.abort();
		}
		const filename = pathname.slice('/assets/'.length);
		downloads.push(filename);
		const bytes = assets.get(filename);
		return bytes
			? route.fulfill({ contentType: 'font/woff2', body: bytes })
			: route.abort();
	});
	await page.goto('https://fonts.test/');
	await page.addStyleTag({
		content: `
		@font-face{font-family:Original;src:url(/original)}
		body{margin:0;font:64px/96px sans-serif;white-space:pre;font-optical-sizing:none}
		span{display:block;width:max-content}
		`,
	});
	// Trigger normal layout, not fonts.load(): forcing a face masks unicode-range bugs.
	const { widths, failed, colr } = await page.evaluate(
		async ({ text, family }) => {
			const rows = [
				`"${family}",sans-serif`,
				'Original,sans-serif',
				'sans-serif',
			].map((font) => {
				const row = document.createElement('span');
				row.style.fontFamily = font;
				row.textContent = text;
				document.body.append(row);
				return row;
			});
			rows[1].style.fontVariationSettings = '"opsz" 14';
			document.body.getBoundingClientRect();
			await document.fonts.ready;
			return {
				widths: rows.map((row) => row.getBoundingClientRect().width),
				failed: Array.from(document.fonts).some((f) => f.status === 'error'),
				colr: CSS.supports('font-tech(color-COLRv1)'),
			};
		},
		{ family, text },
	);
	const image = await page.screenshot();
	const { ink, originalInk, color, delta, fallback } = await page.evaluate(
		comparePixels,
		{ png: image.toString('base64'), icon: bundle.id === 'material-icons' },
	);
	// Report the root cause once. A rejected download also changes width and pixels.
	const problem = () => {
		if (failed) {
			return 'browser rejected a font';
		}
		if (bundle.group === 'slices' && !downloads[0]?.includes('-latin-')) {
			return `expected Latin only, got ${downloads.length} requests`;
		}
		const expected = bundle.id === 'tunel' ? 2 : 1;
		if (downloads.length !== expected) {
			return `expected ${expected} font requests, got ${downloads.length}`;
		}
		if (
			bundle.group === 'color' &&
			colr &&
			/-(mono|svg)\.woff2$/.test(downloads[0])
		) {
			return 'loaded fallback instead of COLRv1';
		}
		if (!ink) {
			return 'blank';
		}
		if (fallback < ink * 0.01) {
			return 'system fallback';
		}
		if (Math.abs(widths[0] - widths[1]) > 1) {
			return 'advance differs by >1px';
		}
		// Foldit is grayscale and its original renders blank without COLRv1.
		if (bundle.group === 'color' && bundle.id !== 'foldit' && !color) {
			return 'no color';
		}
		if (bundle.id === 'foldit' && !originalInk) {
			return;
		}
		// A missing accent accounts for much less ink than a missing whole glyph.
		const tolerance = bundle.group === 'marks' ? 0.02 : 0.1;
		return delta > ink * tolerance
			? 'artwork differs from original'
			: undefined;
	};
	return { downloads, widths, error: problem(), image };
}

// Playwright runs this in the page, without access to module scope.
async function comparePixels({ png, icon }: { png: string; icon: boolean }) {
	const bitmap = new Image();
	bitmap.src = `data:image/png;base64,${png}`;
	await bitmap.decode();
	const canvas = document.createElement('canvas');
	canvas.width = bitmap.width;
	canvas.height = bitmap.height;
	const ctx = canvas.getContext('2d');
	if (!ctx) {
		throw new Error('Canvas unavailable');
	}
	ctx.drawImage(bitmap, 0, 0);
	const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
	const row = pixels.length / 3;
	// An icon can move vertically when line metrics are normalized.
	// Align its first painted scanline, but compare the whole glyph.
	const stride = canvas.width * 4;
	const top = (start: number) =>
		Math.floor(
			pixels.subarray(start, start + row).findIndex((c) => c < 240) / stride,
		);
	const offset = icon ? (top(row) - top(0)) * stride : 0;
	let ink = 0;
	let originalInk = 0;
	let color = 0;
	let delta = 0;
	let fallback = 0;
	for (let i = 0; i < row; i += 4) {
		if (Math.abs(pixels[i] - pixels[i + 2]) > 15) {
			color++;
		}
		for (let c = i; c < i + 3; c++) {
			ink += 255 - pixels[c];
			originalInk += 255 - pixels[c + row];
			const ref = c + offset;
			const channel = ref >= 0 && ref < row ? pixels[ref + row] : 255;
			delta += Math.abs(pixels[c] - channel);
			fallback += Math.abs(pixels[c] - pixels[c + 2 * row]);
		}
	}
	return { ink, originalInk, color, delta, fallback };
}
