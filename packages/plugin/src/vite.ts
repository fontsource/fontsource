import { posix, relative as relativePath, resolve } from 'node:path';

import postcss from 'postcss';
import {
	type HtmlTagDescriptor,
	isCSSRequest,
	type Plugin,
	type ResolvedConfig,
} from 'vite';

import { digest } from './cache.ts';
import { collect, type Sheet, type Warn } from './discover.ts';
import type { Options } from './options.ts';
import { createTransform, defaultCache } from './transform.ts';
import { serveFonts } from './vite-dev.ts';
import { cssEntries, entryPreloads } from './vite-entries.ts';
import { bindFallback, deferFallbacks } from './vite-fallback.ts';

function isStylesheet(id: string) {
	return (
		isCSSRequest(id) &&
		!/[?&](?:raw|url|worker|sharedworker|commonjs-proxy|transform-only|inline(?!-css))\b/.test(
			id,
		)
	);
}

export default function fontsource(options: Options = {}): Plugin {
	let config: ResolvedConfig;
	let transform: ReturnType<typeof createTransform>;
	const sheets = new Map<string, Sheet>();
	let entries: ReturnType<typeof cssEntries>;
	let invalidate: (() => string) | undefined;
	let preloads = new Map<string, string[]>();
	let sheet: string | undefined;
	const file = (name: string) =>
		posix.join(config.build.assetsDir, 'fontsource', name);
	const warn: Warn = (message, decl) => {
		const file = decl.source?.input.file;
		const location = file
			? `${relativePath(config.root, file)}:${decl.source?.start?.line}: `
			: '';
		config.logger.warnOnce(`Fontsource: ${location}${message}`);
	};
	const relative = () => config.base === './' || config.base === '';

	function indexStyle(code: string, id: string) {
		if (!isStylesheet(id)) {
			return;
		}
		const url = invalidate?.();
		const from = id.split('?')[0];
		const root =
			transform.included.size || /font|--/i.test(code)
				? postcss.parse(code, { from })
				: undefined;
		const declarations = root ? collect(root) : [];
		if (!root || (!declarations.length && !transform.included.size)) {
			sheets.delete(id);
			return;
		}
		// Index the authored values, not the fallback bindings we send to Vite.
		sheets.set(
			id,
			declarations.map(({ decl, face }) => ({ decl: decl.clone(), face })),
		);
		const deferred =
			options.fallback !== false &&
			deferFallbacks(declarations, transform.overrides);
		if (url) {
			root.prepend(`@import url("${url}");`);
		}
		if (url || deferred) {
			return root;
		}
	}

	return {
		name: 'fontsource',
		applyToEnvironment: (environment) =>
			environment.config.consumer === 'client',
		configResolved(resolved) {
			config = resolved;
			if (config.command === 'build') {
				entries = cssEntries(config.plugins, sheets, indexStyle);
			}
			transform = createTransform(
				options,
				resolve(config.root, options.cacheDir ?? defaultCache(config.root)),
				bindFallback,
			);
		},
		configureServer(server) {
			invalidate = serveFonts(server, file, (emit) =>
				transform.render(sheets.values(), emit, warn),
			);
		},
		hotUpdate({ file, modules }) {
			let changed = sheets.delete(file);
			for (const mod of modules) {
				if (mod.id && isStylesheet(mod.id)) {
					// A previously unrelated sheet can acquire a font declaration.
					sheets.delete(mod.id);
					changed = true;
				}
			}
			if (!changed) {
				return;
			}
			invalidate?.();
			// Re-run importing styles as well: removing the last feature or an
			// owned face must also update sheets which still use that family.
			const affected = new Set(modules);
			for (const id of sheets.keys()) {
				const mod = this.environment.moduleGraph.getModuleById(id);
				if (mod) {
					affected.add(mod);
				}
			}
			return [...affected];
		},
		// Build collects the final CSS at extraction; dev needs a regular
		// transform so Vite can return direct stylesheets with their maps.
		transform(code, id) {
			const style = invalidate && indexStyle(code, id);
			if (!style) {
				return;
			}
			const result = style.toResult({
				from: id.split('?')[0],
				map: { inline: false, annotation: false },
			});
			return { code: result.css, map: result.map?.toString() };
		},
		// Wait for the whole graph: a separate JS import may supply a face,
		// theme variable or feature. Never rewrite already hashed CSS assets.
		async renderStart() {
			sheet = undefined;
			for (const id of sheets.keys()) {
				if (!this.getModuleInfo(id)) {
					entries.delete(id);
					sheets.delete(id);
				}
			}
			const { css, candidates } = await transform.render(
				sheets.values(),
				(asset) => {
					const fileName = file(asset.name);
					this.emitFile({ type: 'asset', fileName, source: asset.bytes });
					return relative() ? `./${asset.name}` : config.base + fileName;
				},
				warn,
				options.report ? (message) => config.logger.info(message) : undefined,
			);
			let ref: string | undefined;
			if (css) {
				sheet = file(`${digest(css).slice(0, 16)}.css`);
				ref = this.emitFile({
					type: 'asset',
					fileName: sheet,
					source: css,
				});
			}
			for (const link of entries.values()) {
				await link(ref);
			}
			preloads = entryPreloads(this, sheets, transform.included, candidates);
		},
		renderChunk(_code, chunk) {
			if (
				sheet &&
				!entries.has(chunk.facadeModuleId ?? '') &&
				((transform.included.size && chunk.isEntry) ||
					Object.keys(chunk.modules).some((id) => sheets.has(id)))
			) {
				chunk.viteMetadata?.importedCss.add(sheet);
			}
		},
		transformIndexHtml(html, { path, bundle, chunk, filename }) {
			if (config.command === 'serve' && transform.included.size) {
				return [
					{
						tag: 'link',
						attrs: { rel: 'stylesheet', href: `${config.base}@fontsource.css` },
					},
				];
			}
			if (!sheet || !bundle) {
				return;
			}
			const href = (name: string) =>
				relative()
					? posix.relative(posix.dirname(path), `/${name}`)
					: config.base + name;
			const tags: HtmlTagDescriptor[] = [];
			if (
				(!config.build.cssCodeSplit || transform.included.size) &&
				!html.includes(sheet)
			) {
				tags.push({
					tag: 'link',
					attrs: { rel: 'stylesheet', href: href(sheet) },
				});
			}
			const files = preloads.get(chunk?.facadeModuleId ?? filename) ?? [];
			for (const name of files) {
				tags.push({
					tag: 'link',
					attrs: {
						rel: 'preload',
						as: 'font',
						type: 'font/woff2',
						crossorigin: 'anonymous',
						href: href(file(name)),
					},
				});
			}
			return tags;
		},
	};
}
