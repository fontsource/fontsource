import type { ViteDevServer } from 'vite';

import type { Asset } from './transform.ts';

// Render on the CSS request, after Vite has transformed the importing
// modules. All consumers of a revision share one promise.
export function serveFonts(
	server: ViteDevServer,
	assetUrl: (name: string) => string,
	render: (emit: (asset: Asset) => string) => Promise<{ css: string }>,
) {
	const { base } = server.config;
	const stylesheet = `${base}@fontsource.css`;
	let revision = 0;
	let current: Promise<string> | undefined;
	let assets = new Map<string, Asset>();
	let previous = new Map<string, Asset>();

	function css(): Promise<string> {
		current ??= build(revision);
		return current;
	}

	async function build(id: number): Promise<string> {
		const next = new Map<string, Asset>();
		try {
			const { css: result } = await render((asset) => {
				const url = assetUrl(asset.name);
				next.set(url, asset);
				return url;
			});
			if (id === revision) {
				// Browsers can still request the last sheet's assets during HMR.
				previous = assets;
				assets = next;
				return result;
			}
		} catch (error) {
			if (id === revision) {
				current = undefined;
				throw error;
			}
		}
		// Neither a stale success nor a stale failure can replace a newer render.
		return css();
	}

	server.middlewares.use((req, res, next) => {
		const path = req.url?.split('?')[0];
		if (path === stylesheet) {
			void css()
				.then((result) => {
					res.setHeader('Content-Type', 'text/css');
					res.setHeader('Cache-Control', 'no-store');
					res.end(result);
				})
				.catch(next);
			return;
		}
		const asset = path && (assets.get(path) ?? previous.get(path));
		if (!asset) {
			return next();
		}
		res.setHeader(
			'Content-Type',
			asset.name.endsWith('.woff2')
				? 'font/woff2'
				: 'text/plain; charset=utf-8',
		);
		res.setHeader('Cache-Control', 'public,max-age=31536000,immutable');
		res.end(asset.bytes);
	});
	return () => {
		current = undefined;
		// Vite injects JS-imported CSS into the backend document, not the Vite origin.
		return `${server.config.server.origin ?? ''}${stylesheet}?v=${++revision}`;
	};
}
