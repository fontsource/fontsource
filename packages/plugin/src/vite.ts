import { posix, relative as relativePath, resolve } from 'node:path';

import postcss from 'postcss';
import {
	type HtmlTagDescriptor,
	isCSSRequest,
	type Plugin,
	type ResolvedConfig,
	type Rolldown,
} from 'vite';

import { digest } from './cache.ts';
import { collect, type Sheet, type Warn } from './discover.ts';
import { type Options, resolveOptions } from './options.ts';
import { createTransform, cssUrl, defaultCache } from './transform.ts';
import { serveFonts } from './vite-dev.ts';
import {
	assetReference,
	chunkStyles,
	cssEntries,
	entryPreloads,
	fontUrls,
	renderedStyles,
} from './vite-entries.ts';
import { bindFallback, deferFallbacks } from './vite-fallback.ts';

// Replayed modules need the new import URL, not another graph scan.
function sameInputs(a: Sheet, b: Sheet) {
	return (
		a.shared.size === b.shared.size &&
		a.shared.isSubsetOf(b.shared) &&
		a.declarations.length === b.declarations.length &&
		a.declarations.every(({ decl, face }, i) => {
			const next = b.declarations[i];
			return (
				face === next.face &&
				decl.prop === next.decl.prop &&
				decl.value === next.decl.value
			);
		})
	);
}

function isStylesheet(id: string) {
	return (
		isCSSRequest(id) &&
		!/[?&](?:raw|url|worker|sharedworker|commonjs-proxy|transform-only|inline(?!-css))\b/.test(
			id,
		)
	);
}

export default function fontsource<Name extends string>(
	options: Options<'vite', Name> = {},
): Plugin {
	const resolvedOptions = resolveOptions(options, 'vite');
	let config: ResolvedConfig;
	let transform: ReturnType<typeof createTransform>;
	const sheets = new Map<string, Sheet>();
	let entries: ReturnType<typeof cssEntries>;
	let dev: ReturnType<typeof serveFonts> | undefined;
	let preloads = new Map<string, string[]>();
	let sheet: string | undefined;
	let companionEntries = new Set<string>();
	let ready: Promise<void> | undefined;
	let urls: ReturnType<typeof fontUrls>;
	const file = (name: string) =>
		posix.join(config.build.assetsDir, 'fontsource', name);
	// Encode the physical filename once, separately from Vite's URL prefix.
	const assetUrl = (fileName: string) =>
		cssUrl(config.base + encodeURI(fileName));
	const warn: Warn = (message, decl) => {
		const file = decl.source?.input.file;
		const location = file
			? `${relativePath(config.root, file)}:${decl.source?.start?.line}: `
			: '';
		config.logger.warnOnce(`Fontsource: ${location}${message}`);
	};
	const stylesheet = (href: string): HtmlTagDescriptor => ({
		tag: 'link',
		attrs: { rel: 'stylesheet', href },
	});
	const relative = () =>
		config.base === './' ||
		config.base === '' ||
		(config.build.lib && config.base === '/');

	function removeSheet(id: string | null) {
		if (id && sheets.delete(id)) {
			dev?.changed(id);
		}
	}

	function indexStyle(code: string, id: string) {
		if (!isStylesheet(id)) {
			return;
		}
		if (!resolvedOptions.included.size && !/font|--|\\/i.test(code)) {
			removeSheet(id);
			return;
		}
		const root = postcss.parse(code, { from: id.split('?')[0] });
		const style = collect(root);
		const active = resolvedOptions.included.size || style.declarations.length;
		if (!active && !style.shared.size) {
			removeSheet(id);
			return;
		}
		// Index the authored values, not the fallback bindings we send to Vite.
		const previous = sheets.get(id);
		sheets.set(id, {
			shared: style.shared,
			declarations: style.declarations.map(({ decl, face }) => ({
				decl: decl.clone(),
				face,
			})),
		});
		if (dev && (!previous || !sameInputs(previous, style))) {
			dev.changed(id);
		}
		if (!active) {
			return;
		}
		const deferred =
			options.fallback !== false &&
			deferFallbacks(style, resolvedOptions.overrides);
		if (dev) {
			root.prepend(`@import url("${dev.href()}");`);
		}
		// Even untouched active CSS can carry faces when Vite extracts it.
		return dev || deferred ? root : code;
	}

	// Wait for the whole graph: a separate JS import may supply a face,
	// theme variable or feature. Never rewrite already hashed CSS assets.
	async function renderFonts(
		graph: Rolldown.PluginContext,
		chunks: Rolldown.RenderedChunk[],
	) {
		sheet = undefined;
		for (const id of sheets.keys()) {
			if (!graph.getModuleInfo(id)) {
				entries.delete(id);
				sheets.delete(id);
			}
		}
		const runtime = resolvedOptions.included;
		const { active, groups, inline, companions } = renderedStyles(
			graph,
			chunks,
			sheets,
			entries,
			runtime.size > 0,
		);
		companionEntries = companions;
		const directUrls = new Map<string, string>();
		const directUrl = (name: string) =>
			relative() ? `./${name}` : assetUrl(file(name));
		urls.clear();
		const result = await transform.render(
			transform.scan(active.values(), warn),
			(asset) => {
				const fileName = file(asset.name);
				const ref = graph.emitFile({
					type: 'asset',
					fileName,
					source: asset.bytes,
				});
				if (
					groups.size &&
					asset.name.endsWith('.woff2') &&
					(relative() || config.build.lib || config.experimental.renderBuiltUrl)
				) {
					urls.set(fileName, undefined);
					const token = assetReference(ref);
					if (companions.size) {
						directUrls.set(token, asset.name);
					}
					return token;
				}
				return directUrl(asset.name);
			},
			options.report ? (message) => config.logger.info(message) : undefined,
			config.root,
		);
		preloads = entryPreloads(graph, chunks, active, runtime, result.candidates);

		// Embed in the existing stylesheet whenever possible. A lazy chunk
		// needs its own fonts, not the entry's runtime-only families.
		let merged = result.css;
		for (const [chunk, group] of groups) {
			let prefix = merged;
			if (config.build.cssCodeSplit && (groups.size > 1 || companions.size)) {
				const include = chunk.isEntry || config.build.lib ? runtime : undefined;
				prefix = chunkStyles(group.values(), result, include);
			}
			for (const id of group.keys()) {
				await entries.get(id)?.(prefix);
				prefix = '';
			}
			merged = '';
		}
		if (companions.size) {
			// A standalone sheet bypasses Vite's CSS URL resolution. Resolve
			// only our own generated references, before hashing this asset.
			const css = chunkStyles(inline, result, runtime).replace(
				/"__VITE_ASSET__[^"]+__"/g,
				(token) => {
					const name = directUrls.get(token);
					if (!name) {
						throw new Error('Fontsource: missing companion font URL');
					}
					// Suppress a conflicting preload if Vite rewrites this URL elsewhere.
					urls.set(file(name), '');
					return directUrl(name);
				},
			);
			if (css) {
				sheet = file(`${digest(css).slice(0, 16)}.css`);
				graph.emitFile({ type: 'asset', fileName: sheet, source: css });
			}
		}
	}

	return {
		name: 'fontsource',
		applyToEnvironment: (environment) =>
			environment.config.consumer === 'client',
		configResolved(resolved) {
			config = resolved;
			if (config.command === 'build') {
				entries = cssEntries(config, indexStyle);
				urls = fontUrls(config, Boolean(config.build.lib && relative()));
			}
			transform = createTransform(
				resolvedOptions,
				resolve(config.root, options.cacheDir ?? defaultCache),
				bindFallback,
			);
		},
		configureServer(server) {
			dev = serveFonts(
				server,
				sheets,
				transform,
				warn,
				(name) => assetUrl(file(name)),
				{
					runtime: resolvedOptions.included.size > 0,
					fallback: options.fallback !== false,
				},
			);
		},
		async hotUpdate({ type, file, modules }) {
			if (type !== 'delete') {
				// Even a previously visited lazy route can own a face. Refresh its
				// transformed CSS without waiting for another client to visit it.
				for (const mod of modules) {
					if (mod.id && isStylesheet(mod.id)) {
						await this.environment.warmupRequest(mod.url);
					}
				}
				return;
			}
			for (const id of [file, ...modules.map((mod) => mod.id)]) {
				removeSheet(id);
			}
		},
		// Build collects the final CSS at extraction; dev needs a regular
		// transform so Vite can return direct stylesheets with their maps.
		transform(code, id) {
			const style = dev && indexStyle(code, id);
			if (!style || typeof style === 'string') {
				return;
			}
			const result = style.toResult({
				from: id.split('?')[0],
				map: { inline: false, annotation: false },
			});
			return { code: result.css, map: result.map?.toString() };
		},
		renderStart() {
			ready = undefined;
		},
		async renderChunk(_code, chunk, _options, { chunks }) {
			// All chunks share the post-tree-shaking graph. Finish replay before
			// any of them reaches Vite's CSS collector, including on Vite 8.0.
			ready ??= renderFonts(this, Object.values(chunks));
			await ready;
			if (sheet && companionEntries.has(chunk.facadeModuleId ?? '')) {
				chunk.viteMetadata?.importedCss.add(sheet);
			}
		},
		// Vite tracks every asset reference for SSR. A font-face URL doesn't
		// mean the page should preload that subset, weight or style.
		generateBundle(_options, bundle) {
			if (!config.build.ssrManifest || !urls.size) {
				return;
			}
			for (const chunk of Object.values(bundle)) {
				if (chunk.type !== 'chunk' || !chunk.viteMetadata) {
					continue;
				}
				const assets = chunk.viteMetadata.importedAssets;
				for (const asset of assets) {
					if (urls.has(asset)) {
						assets.delete(asset);
					}
				}
			}
		},
		transformIndexHtml(html, { path, bundle, chunk, filename }) {
			if (dev && resolvedOptions.included.size) {
				return [stylesheet(dev.href())];
			}
			if (!bundle) {
				return;
			}
			const href = (name: string) =>
				relative()
					? encodeURI(posix.relative(posix.dirname(path), `/${name}`))
					: assetUrl(name);
			const entry = chunk?.facadeModuleId ?? filename;
			const tags: HtmlTagDescriptor[] = [];
			if (sheet && companionEntries.has(entry) && !html.includes(sheet)) {
				tags.push(stylesheet(href(sheet)));
			}
			for (const name of preloads.get(entry) ?? []) {
				const url = urls.get(file(name));
				if (url === null) {
					continue;
				}
				tags.push({
					tag: 'link',
					attrs: {
						rel: 'preload',
						as: 'font',
						type: 'font/woff2',
						crossorigin: 'anonymous',
						href: url || href(file(name)),
					},
				});
			}
			return tags;
		},
	};
}
