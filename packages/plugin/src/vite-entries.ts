import type { Root } from 'postcss';
import type { Plugin, Rolldown } from 'vite';

import { references, type Sheet } from './discover.ts';

// URL-only template helpers never read manifest[entry].css. Vite 8 has no late
// CSS hook: capture the final CSS at its collector, after other transforms.
// Replay just that collector once graph-wide ownership is known, before Vite
// resolves relative URLs, extracts CSS and computes the entry's content hash.
export function cssEntries(
	plugins: readonly Plugin[],
	sheets: Map<string, Sheet>,
	indexStyle: (css: string, id: string) => Root | undefined,
) {
	const entries = new Map<string, (ref?: string) => unknown>();
	const hook = plugins.find(
		(plugin) => plugin.name === 'vite:css-post',
	)?.transform;
	if (!hook || typeof hook === 'function') {
		throw new Error('Fontsource: incompatible Vite CSS collector');
	}
	const collect = hook.handler;
	hook.handler = function (css, id, ...rest) {
		if (this.environment.config.consumer !== 'client') {
			return collect.call(this, css, id, ...rest);
		}
		css = indexStyle(css, id)?.toString() ?? css;
		if (sheets.has(id) && this.getModuleInfo(id)?.isEntry) {
			entries.set(id, (ref) => {
				const link = ref ? `@import url("__VITE_ASSET__${ref}__");\n` : '';
				return collect.call(this, link + css, id, ...rest);
			});
		} else {
			entries.delete(id);
		}
		return collect.call(this, css, id, ...rest);
	};
	return entries;
}

// Before Vite removes pure CSS chunks, follow static imports only. A lazy
// route or a theme token nobody references must not cause a preload.
export function entryPreloads(
	graph: Rolldown.PluginContext,
	sheets: Map<string, Sheet>,
	included: Set<string>,
	candidates: Map<string, string>,
) {
	const preloads = new Map<string, string[]>();
	if (!candidates.size) {
		return preloads;
	}
	for (const entry of graph.getModuleIds()) {
		if (!graph.getModuleInfo(entry)?.isEntry) {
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
