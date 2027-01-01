import type { ViteDevServer } from 'vite';

import { digest } from './cache.ts';
import type { Sheet, Usage, Warn } from './discover.ts';
import { hasTextFallback } from './metrics.ts';
import type { Asset, createTransform } from './transform.ts';
import { fallbackKeys } from './vite-fallback.ts';

// Render on the CSS request, after Vite has transformed the importing
// modules. All consumers of a revision share one promise.
export function serveFonts(
	server: ViteDevServer,
	sheets: Map<string, Sheet>,
	transform: ReturnType<typeof createTransform>,
	warn: Warn,
	assetUrl: (name: string) => string,
	{ runtime, fallback }: { runtime: boolean; fallback: boolean },
) {
	const scan = () => transform.scan(sheets.values(), warn);
	const { base } = server.config;
	const stylesheet = `${base}@fontsource.css`;
	let revision = 0;
	let current: Promise<{ css: string; etag: string }> | undefined;
	let assets = new Map<string, Asset>();
	let previous = new Map<string, Asset>();

	let signature: string | undefined;
	function usageKey({ families, axes, features }: Usage) {
		return JSON.stringify([
			families.map(({ name, plan, uses }) => [
				name,
				fallback && hasTextFallback(plan) && fallbackKeys(name, uses),
			]),
			[...axes].sort(),
			[...features].sort(),
		]);
	}
	function css() {
		if (current === undefined) {
			const usage = scan();
			signature = usageKey(usage);
			current = build(revision, usage);
		}
		return current;
	}

	async function build(
		id: number,
		usage: Usage,
	): Promise<{ css: string; etag: string }> {
		const next = new Map<string, Asset>();
		try {
			const { css: result } = await transform.render(
				usage,
				(asset) => {
					const url = assetUrl(asset.name);
					next.set(url, asset);
					return url;
				},
				undefined,
				server.config.root,
			);
			if (id === revision) {
				// Browsers can still request the last sheet's assets during HMR.
				previous = assets;
				assets = next;
				return { css: result, etag: `"${digest(result)}"` };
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
				.then(({ css: result, etag }) => {
					res.setHeader('Content-Type', 'text/css');
					res.setHeader('Cache-Control', 'no-cache');
					res.setHeader('ETag', etag);
					if (req.headers['if-none-match'] === etag) {
						res.statusCode = 304;
						res.end();
						return;
					}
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
	function changed(id: string) {
		if (signature === undefined || signature === usageKey(scan())) {
			return;
		}
		// Coalesce transforms until a browser actually requests this graph.
		// A later change (including lazy ownership) must refresh older imports.
		signature = undefined;
		current = undefined;
		revision++;
		const client = server.environments.client;
		if (runtime) {
			// Vite owns the runtime-only HTML link, not a CSS module.
			const path = '/@fontsource.css';
			client.hot.send({
				type: 'update',
				updates: [
					{
						type: 'css-update',
						path,
						acceptedPath: path,
						timestamp: revision,
					},
				],
			});
		}
		for (const [other, sheet] of sheets) {
			if (other === id || (!runtime && !sheet.declarations.length)) {
				continue;
			}
			const mod = client.moduleGraph.getModuleById(other);
			if (mod) {
				void client
					.reloadModule(mod)
					.catch((error) => server.config.logger.error(String(error)));
			}
		}
	}
	return {
		changed,
		// JS-imported CSS lives in the backend document, not the Vite origin.
		href: () =>
			`${server.config.server.origin ?? ''}${stylesheet}?t=${revision}`,
	};
}
