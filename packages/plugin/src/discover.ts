import type { Declaration, Root } from 'postcss';

import { lookup, suggestFamily } from './catalog.ts';
import { primary, settings } from './css-values.ts';
import type { FamilyOptions } from './options.ts';

// Keep Vite's graph index proportional to the font declarations, not to
// all the CSS rules and PostCSS parent links in the application.
export type Sheet = { decl: Declaration; face: boolean }[];

export function collect(root: Root) {
	const sheet: Sheet = [];
	root.walkDecls(/^(?:font(?:-|$)|--)/i, (decl) => {
		const face =
			decl.parent?.type === 'atrule' &&
			decl.parent.name.toLowerCase() === 'font-face';
		if (!face || decl.prop.toLowerCase() === 'font-family') {
			sheet.push({ decl, face });
		}
	});
	return sheet;
}

export type Use = NonNullable<ReturnType<typeof primary>>;
export type Warn = (message: string, decl: Declaration) => void;
export type Overrides = ReadonlyMap<string, FamilyOptions | false>;

// Walk only referenced custom properties. During Vite transforms another
// module may reference any token in this sheet, so bind all candidates.
export function references(sheets: Iterable<Sheet>, bindTokens = false) {
	const variables: Declaration[] = [];
	const properties: Declaration[] = [];
	const pending = new Map<Declaration, boolean>();
	for (const sheet of sheets) {
		for (const { decl, face } of sheet) {
			if (decl.prop.startsWith('--')) {
				variables.push(decl);
				if (bindTokens) {
					pending.set(decl, false);
				}
				continue;
			}
			if (!face) {
				properties.push(decl);
			}
			if (/^font(?:-family)?$/i.test(decl.prop)) {
				pending.set(decl, face);
			}
		}
	}
	const definitions = Map.groupBy(variables, (decl) => decl.prop);
	const owned = new Set<string>();
	const uses: Use[] = [];
	const axes = new Set<string>();
	// A live Map visits each declaration once, even for cyclic var() chains.
	for (const [decl, face] of pending) {
		const use = primary(decl, axes, (name) => {
			for (const def of definitions.get(name) ?? []) {
				pending.set(def, false);
			}
		});
		if (!use?.label) {
			continue;
		}
		if (face) {
			owned.add(use.label.toLowerCase());
		} else {
			uses.push(use);
		}
	}
	const requests = Map.groupBy(uses, (use) => use.label.toLowerCase());
	for (const name of owned) {
		requests.delete(name);
	}
	return { requests, owned, axes, definitions, properties };
}

export function* resolveFamilies(
	requests: Map<string, Use[]>,
	overrides: Overrides,
	warn?: Warn,
) {
	for (const [name, uses] of requests) {
		if (overrides.get(name) === false) {
			continue;
		}
		const plan = lookup(name);
		if (!plan) {
			const match = warn && name.length >= 5 && suggestFamily(name);
			if (match && uses.length) {
				warn?.(
					`Unknown font "${uses[0].label}". Did you mean "${match}"? Leaving it unchanged.`,
					uses[0].decl,
				);
			}
			continue;
		}
		const config =
			overrides.get(name) ?? overrides.get(plan.family.toLowerCase()) ?? {};
		if (config !== false) {
			yield { name, plan, config, uses };
		}
	}
}

export function discover(
	sheets: Iterable<Sheet>,
	overrides: Overrides,
	included: Set<string>,
	warn: Warn,
) {
	const { requests, owned, axes, definitions, properties } = references(sheets);
	for (const name of included) {
		if (!owned.has(name) && !requests.has(name)) {
			requests.set(name, []);
		}
	}
	const families = Array.from(resolveFamilies(requests, overrides, warn));
	// Module transforms can finish in any order.
	families.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
	const features = new Set<string>();
	if (families.length) {
		for (const decl of properties) {
			settings(decl, definitions, axes, features);
		}
	}
	return { families, features, axes };
}
export type Usage = ReturnType<typeof discover>;
