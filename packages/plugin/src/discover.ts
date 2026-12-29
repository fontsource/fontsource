import { ident } from 'css-tree';
import type { Declaration, Root } from 'postcss';

import { lookup, suggestFamily } from './catalog.ts';
import {
	collectVariables,
	mayContainFamily,
	primary,
	settings,
} from './css-values.ts';
import type { FamilyOptions } from './options.ts';

// Keep detached font declarations and only the names of tokens that also
// drive other properties. Adding a fallback to a content string breaks it.
export function collect(root: Root) {
	const declarations: { decl: Declaration; face: boolean }[] = [];
	const shared = new Set<string>();
	root.walkDecls((decl) => {
		const face =
			decl.parent?.type === 'atrule' &&
			decl.parent.name.toLowerCase() === 'font-face';
		if (
			face
				? decl.prop.toLowerCase() === 'font-family'
				: /^(?:font(?:-|$)|--)/i.test(decl.prop)
		) {
			declarations.push({ decl, face });
		} else {
			collectVariables(decl.value, shared);
		}
	});
	return { declarations, shared };
}

export type Sheet = ReturnType<typeof collect>;
export type Use = NonNullable<ReturnType<typeof primary>>;
export type Warn = (message: string, decl: Declaration) => void;
export type Overrides = ReadonlyMap<string, FamilyOptions | false>;

// Walk only referenced custom properties. During Vite transforms another
// module may reference any token in this sheet, so bind all candidates.
export function references(
	sheets: Iterable<Sheet>,
	bindTokens = false,
	graphDefinitions?: Map<string, Declaration[]>,
) {
	const variables: Declaration[] = [];
	const properties: Declaration[] = [];
	const families = new Set<Declaration>();
	const fonts = new Set<Declaration>();
	const shared = new Set<string>();
	const owned = new Set<string>();
	const axes = new Set<string>();
	for (const sheet of sheets) {
		for (const name of sheet.shared) {
			shared.add(name);
		}
		for (const { decl, face } of sheet.declarations) {
			index(decl, face);
		}
	}
	function index(decl: Declaration, face: boolean) {
		const prop = decl.prop.toLowerCase();
		if (face) {
			const use = primary(decl, false, axes);
			if (use) {
				owned.add(use.label.toLowerCase());
			}
		} else if (prop.startsWith('--')) {
			variables.push(decl);
			if (bindTokens && mayContainFamily(decl.value)) {
				families.add(decl);
				fonts.add(decl);
			}
		} else {
			properties.push(decl);
			if (prop === 'font') {
				fonts.add(decl);
			} else if (prop === 'font-family') {
				families.add(decl);
			} else {
				collectVariables(decl.value, shared);
			}
		}
	}
	// Binding visits all candidates directly. Only shared non-font readers
	// need an alias index in that pass.
	const definitions =
		graphDefinitions ??
		(bindTokens && !shared.size
			? new Map<string, Declaration[]>()
			: Map.groupBy(variables, (decl) => ident.decode(decl.prop)));
	// Follow aliases transitively. Live Sets stop cycles without recursion.
	for (const name of shared) {
		for (const def of definitions.get(name) ?? []) {
			collectVariables(def.value, shared);
		}
	}
	function reference(name: string, shorthand: boolean) {
		const pending = shorthand ? fonts : families;
		for (const def of definitions.get(name) ?? []) {
			pending.add(def);
		}
	}
	// A shorthand can reference a family, not the other way around.
	const uses: Use[] = [];
	for (const pending of [fonts, families]) {
		for (const decl of pending) {
			const use = primary(
				decl,
				pending === fonts,
				axes,
				bindTokens ? undefined : reference,
			);
			if (use?.label) {
				uses.push(use);
			}
		}
	}
	const requests = Map.groupBy(uses, (use) => use.label.toLowerCase());
	for (const name of owned) {
		requests.delete(name);
	}
	return { requests, owned, axes, definitions, properties, shared };
}

export function* resolveFamilies(
	{ requests, shared }: ReturnType<typeof references>,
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
			// Shared references still need fonts and diagnostics. Only skip the
			// fallback edits that would change their value outside a font stack.
			yield {
				name,
				plan,
				config,
				uses: uses.filter(({ decl }) => !shared.has(ident.decode(decl.prop))),
			};
		}
	}
}

export function discover(
	sheets: Iterable<Sheet>,
	overrides: Overrides,
	included: Set<string>,
	warn: Warn,
) {
	const refs = references(sheets);
	const { requests, owned, axes, definitions, properties } = refs;
	for (const name of included) {
		if (!owned.has(name) && !requests.has(name)) {
			requests.set(name, []);
		}
	}
	const families = Array.from(resolveFamilies(refs, overrides, warn));
	// Module transforms can finish in any order.
	families.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
	const features = new Set<string>();
	if (families.length) {
		// Utility stylesheets repeat the same feature and axis declarations.
		// Resolve each value once in its property context.
		for (const [prop, declarations] of Map.groupBy(properties, (decl) =>
			decl.prop.toLowerCase(),
		)) {
			settings(prop, declarations, definitions, axes, features);
		}
	}
	return { families, features, axes, definitions };
}
export type Usage = ReturnType<typeof discover>;
