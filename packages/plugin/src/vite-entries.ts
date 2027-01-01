import { posix } from 'node:path';

import type { Root } from 'postcss';
import type { CustomPluginOptionsVite, ResolvedConfig, Rolldown } from 'vite';

import { references, type Sheet, type Usage } from './discover.ts';

// Vite replaces these inside @font-face. Keep the quotes
// until it has resolved the final paths, which can contain parentheses.
export const assetReference = (ref: string) => `"__VITE_ASSET__${ref}__"`;

// URL-only template helpers never read manifest[entry].css. Vite 8 has no late
// CSS hook: capture the final CSS at its collector, after other transforms.
// Replay just that collector once graph-wide ownership is known, before Vite
// resolves relative URLs, extracts CSS and computes the entry's content hash.
export function cssEntries(
	config: ResolvedConfig,
	indexStyle: (css: string, id: string) => Root | string | undefined,
) {
	const entries = new Map<string, (prefix: string) => unknown>();
	const hook = config.plugins.find(
		(plugin) => plugin.name === 'vite:css-post',
	)?.transform;
	if (!hook || typeof hook === 'function') {
		throw new Error('Fontsource: incompatible Vite CSS collector');
	}
	const collect = hook.handler;
	hook.handler = function (source, id, ...rest) {
		let css = source;
		if (this.environment.config.consumer !== 'client') {
			return collect.call(this, css, id, ...rest);
		}
		const style = indexStyle(css, id);
		if (style !== undefined) {
			css = style.toString();
			// A watch rebuild can move the definitions to another module.
			let previous = '';
			entries.set(id, (prefix) => {
				if (previous !== prefix) {
					previous = prefix;
					return collect.call(this, prefix + css, id, ...rest);
				}
			});
		} else {
			entries.delete(id);
		}
		return collect.call(this, css, id, ...rest);
	};
	return entries;
}

// Let Vite resolve asset names once. Track the URLs actually used in CSS
// so preloads don't guess at custom CDN paths or request a font twice.
export function fontUrls(config: ResolvedConfig, relativeLibrary: boolean) {
	// undefined: not resolved yet, '': Vite's base, null: unsafe to preload.
	const urls = new Map<string, string | null | undefined>();
	const render = config.experimental.renderBuiltUrl;
	if (!relativeLibrary && (!render || config.build.lib)) {
		return urls;
	}
	const { output } = config.build.rolldownOptions;
	const pattern = (Array.isArray(output) ? output[0] : output)?.assetFileNames;
	config.experimental.renderBuiltUrl = (file, context) => {
		const result = render?.(file, context);
		if (
			context.hostType !== 'css' ||
			context.type !== 'asset' ||
			!urls.has(file)
		) {
			return result;
		}
		if (relativeLibrary) {
			// Vite assumes assetsDir, but library CSS defaults to the output root.
			if (result !== undefined || pattern) {
				return result ?? { relative: true };
			}
			const path = posix.relative(posix.dirname(context.hostId), file);
			return path.startsWith('.') ? path : `./${path}`;
		}
		const url =
			typeof result === 'string' && /^(?:https?:)?\//i.test(result)
				? result.replace(/^[^?#]+/, encodeURI)
				: result
					? null
					: '';
		const previous = urls.get(file);
		urls.set(file, previous === undefined || previous === url ? url : null);
		return result;
	};
	return urls;
}

export function renderedStyles(
	graph: Rolldown.PluginContext,
	chunks: Rolldown.RenderedChunk[],
	sheets: Map<string, Sheet>,
	entries: ReturnType<typeof cssEntries>,
	runtime: boolean,
) {
	// A module can be in the graph but removed from every output by
	// tree-shaking. Don't compile its fonts or let it claim ownership.
	const active = new Map<string, Sheet>();
	const groups = new Map<Rolldown.RenderedChunk, Map<string, Sheet>>();
	const companions = new Set<string>();
	for (const chunk of chunks) {
		const group = new Map<string, Sheet>();
		for (const id of Object.keys(chunk.modules)) {
			const style = sheets.get(id);
			if (!style) {
				continue;
			}
			// Vite also discards component styles tied to a removed export,
			// even when the CSS module itself is still in the chunk.
			const vite: CustomPluginOptionsVite | undefined =
				graph.getModuleInfo(id)?.meta.vite;
			if (vite?.cssScopeTo) {
				const [importer, name] = vite.cssScopeTo;
				const rendered = chunks.some(({ modules }) => {
					const owner = modules[importer];
					return (
						owner &&
						(name === undefined || owner.renderedExports.includes(name))
					);
				});
				if (!rendered) {
					continue;
				}
			}
			active.set(id, style);
			if (entries.has(id)) {
				group.set(id, style);
			}
		}
		if (group.size) {
			groups.set(chunk, group);
		}
	}
	if (runtime) {
		// A backend may build the same CSS as a standalone entry and
		// import it from HTML. That entry already carries runtime faces.
		const styled = new Set(
			groups
				.keys()
				.filter((c) => c.isEntry)
				.map((c) => c.fileName),
		);
		for (const chunk of chunks) {
			if (
				chunk.isEntry &&
				chunk.facadeModuleId &&
				!groups.has(chunk) &&
				!chunk.imports.some((id) => styled.has(id))
			) {
				companions.add(chunk.facadeModuleId);
			}
		}
	}
	// HTML style blocks can be inlined without leaving an output module.
	const inline: Sheet[] = [];
	for (const [id, style] of sheets) {
		const proxy = id.indexOf('?html-proxy&inline-css&');
		if (proxy >= 0) {
			active.set(id, style);
			if (entries.has(id)) {
				inline.push(style);
				companions.add(id.slice(0, proxy));
			}
		}
	}
	return { active, groups, inline, companions };
}

// Resolve the chunk's own font declarations against all theme definitions.
// A shared theme file by itself shouldn't pull in every entry's fonts.
export function chunkStyles(
	styles: Iterable<Sheet>,
	{
		byFamily,
		definitions,
	}: { byFamily: Map<string, string>; definitions: Usage['definitions'] },
	included?: Set<string>,
) {
	const { requests } = references(styles, { graphDefinitions: definitions });
	let css = '';
	for (const [name, rules] of byFamily) {
		if (included?.has(name) || requests.has(name)) {
			css += rules;
		}
	}
	return css;
}

// Before Vite removes pure CSS chunks, follow static imports only. A lazy
// route or a theme token nobody references must not cause a preload.
export function entryPreloads(
	graph: Rolldown.PluginContext,
	chunks: Rolldown.RenderedChunk[],
	sheets: Map<string, Sheet>,
	included: Set<string>,
	candidates: Map<string, string>,
) {
	const preloads = new Map<string, string[]>();
	if (!candidates.size) {
		return preloads;
	}
	for (const { isEntry, facadeModuleId: entry } of chunks) {
		if (!isEntry || !entry) {
			continue;
		}
		const visited = new Set([entry]);
		const styles: Sheet[] = [];
		for (const id of visited) {
			const sheet = sheets.get(id);
			if (sheet) {
				styles.push(sheet);
			}
			for (const dep of graph.getModuleInfo(id)?.importedIds ?? []) {
				visited.add(dep);
			}
		}
		const { requests } = references(styles);
		const files = new Set<string>();
		for (const [family, name] of candidates) {
			if (included.has(family) || requests.has(family)) {
				files.add(name);
			}
		}
		preloads.set(entry, [...files].sort());
	}
	return preloads;
}
