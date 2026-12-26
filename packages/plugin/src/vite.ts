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
	let invalidate: (() => string) | undefined;
	const preloads = new Map<string, Set<string>>();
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
	return {
		name: 'fontsource',
		applyToEnvironment: (environment) =>
			environment.config.consumer === 'client',
		configResolved(resolved) {
			config = resolved;
			transform = createTransform(
				options,
				resolve(config.root, options.cacheDir ?? defaultCache(config.root)),
				'graph',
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
		// Vite's normal transform runs after preprocessors, before CSS becomes JS.
		transform(code, id) {
			if (!isStylesheet(id)) {
				return;
			}
			const url = invalidate?.();
			const from = id.split('?')[0];
			const root = /font|--/i.test(code)
				? postcss.parse(code, { from })
				: undefined;
			const declarations = root && collect(root);
			if (!root || !declarations?.length) {
				sheets.delete(id);
				return;
			}
			sheets.set(
				id,
				declarations.map(({ decl, face }) => ({ decl: decl.clone(), face })),
			);
			const deferred = transform.deferFallbacks(declarations);
			if (url) {
				root.prepend(`@import url("${url}");`);
			} else if (!deferred) {
				return;
			}
			const result = root.toResult({
				from,
				map: { inline: false, annotation: false },
			});
			return { code: result.css, map: result.map?.toString() };
		},
		// Wait for the whole graph: a separate JS import may supply a face,
		// theme variable or feature. Never rewrite already hashed CSS assets.
		async renderStart() {
			sheet = undefined;
			preloads.clear();
			for (const id of sheets.keys()) {
				if (!this.getModuleInfo(id)) {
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
			if (!css) {
				return;
			}
			sheet = file(`${digest(css).slice(0, 16)}.css`);
			this.emitFile({ type: 'asset', fileName: sheet, source: css });
			if (!candidates.size) {
				return;
			}

			// Vite may remove pure CSS chunks before the HTML hook. Record
			// static reachability now, following neither dynamic imports nor
			// unused tokens in a shared theme.
			for (const entry of this.getModuleIds()) {
				if (!this.getModuleInfo(entry)?.isEntry) {
					continue;
				}
				const visited = new Set([entry]);
				const styles: Sheet[] = [];
				for (const id of visited) {
					const style = sheets.get(id);
					if (style) {
						styles.push(style);
					}
					for (const dep of this.getModuleInfo(id)?.importedIds ?? []) {
						visited.add(dep);
					}
				}
				const files = new Set<string>();
				for (const family of transform.families(styles)) {
					const name = candidates.get(family);
					if (name) {
						files.add(file(name));
					}
				}
				preloads.set(entry, files);
			}
		},
		renderChunk(_code, chunk) {
			if (
				sheet &&
				((transform.includes && chunk.isEntry) ||
					Object.keys(chunk.modules).some((id) => sheets.has(id)))
			) {
				chunk.viteMetadata?.importedCss.add(sheet);
			}
		},
		transformIndexHtml(html, { path, bundle, chunk, filename }) {
			if (config.command === 'serve' && transform.includes) {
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
				(!config.build.cssCodeSplit || transform.includes) &&
				!html.includes(sheet)
			) {
				tags.push({
					tag: 'link',
					attrs: { rel: 'stylesheet', href: href(sheet) },
				});
			}
			if (!html.includes(sheet) && !tags.length) {
				return;
			}
			const files = preloads.get(chunk?.facadeModuleId ?? filename);
			for (const name of [...(files ?? [])].sort()) {
				tags.push({
					tag: 'link',
					attrs: {
						rel: 'preload',
						as: 'font',
						type: 'font/woff2',
						crossorigin: 'anonymous',
						href: href(name),
					},
				});
			}
			return tags;
		},
	};
}
