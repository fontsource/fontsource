import { ident } from 'css-tree';
import type { Declaration, Root } from 'postcss';

import { lookup, suggestFamily } from './catalog.ts';
import {
	collectVariables,
	familyReader,
	type Grammar,
	mayContainFamily,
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
export interface Use {
	decl: Declaration;
	label: string;
	start: number;
	end: number;
}
export type Warn = (message: string, decl: Declaration) => void;
export type Overrides = ReadonlyMap<string, FamilyOptions | false>;

// Walk only referenced custom properties. During Vite transforms another
// module may reference any token in this sheet, so bind all candidates.
export function references(
	sheets: Iterable<Sheet>,
	{
		bindTokens,
		graphDefinitions,
		collectSettings,
	}: {
		bindTokens?: boolean;
		graphDefinitions?: Map<string, Declaration[]>;
		collectSettings?: boolean;
	} = {},
) {
	const variables: Declaration[] = [];
	const pending = {
		font: new Set<Declaration>(),
		tail: new Set<Declaration>(),
		family: new Set<Declaration>(),
	};
	const shared = new Set<string>();
	const owned = new Set<string>();
	const properties = new Map<string, Set<string>>();
	const prefixes = collectSettings ? new Set<string>() : undefined;
	if (prefixes) {
		properties.set('font', prefixes);
	}
	const readOwned = familyReader('family', { shared });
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
			const use = readOwned(decl.value);
			if (use) {
				owned.add(use.label.toLowerCase());
			}
		} else if (prop.startsWith('--')) {
			variables.push(decl);
			if (bindTokens && mayContainFamily(decl.value)) {
				pending.family.add(decl);
				pending.font.add(decl);
			}
		} else if (prop === 'font') {
			pending.font.add(decl);
		} else if (prop === 'font-family') {
			pending.family.add(decl);
		} else {
			if (collectSettings) {
				const values = properties.get(prop) ?? new Set<string>();
				if (values.has(decl.value)) {
					return;
				}
				values.add(decl.value);
				properties.set(prop, values);
			}
			collectVariables(decl.value, shared);
		}
	}
	// Binding visits all candidates directly. Only shared non-font readers
	// need an alias index in that pass.
	const definitions =
		graphDefinitions ??
		(bindTokens && !shared.size
			? new Map<string, Declaration[]>()
			: Map.groupBy(variables, (decl) => ident.decode(decl.prop)));
	function reference(name: string, grammar: Grammar) {
		for (const def of definitions.get(name) ?? []) {
			pending[grammar].add(def);
		}
	}
	// A shorthand can narrow to a tail or family, never the reverse.
	// A token can supply both a complete shorthand and a trailing fragment.
	// Keep one edit per declaration, not one per path that reached it.
	const uses = new Map<Declaration, Use>();
	for (const grammar of ['font', 'tail', 'family'] as const) {
		if (!pending[grammar].size) {
			continue;
		}
		const read = familyReader(
			grammar,
			bindTokens ? { shared } : { shared, reference, prefixes, definitions },
		);
		const token = bindTokens && familyReader(grammar);
		for (const decl of pending[grammar]) {
			const parse = token && decl.prop.startsWith('--') ? token : read;
			const use = parse(decl.value);
			if (use?.label && !uses.has(decl)) {
				uses.set(decl, { ...use, decl });
			}
		}
	}
	// Follow aliases transitively. Live Sets stop cycles without recursion.
	for (const name of shared) {
		for (const def of definitions.get(name) ?? []) {
			collectVariables(def.value, shared);
		}
	}
	const requests = Map.groupBy(uses.values(), (use) => use.label.toLowerCase());
	for (const name of owned) {
		requests.delete(name);
	}
	return { requests, owned, definitions, shared, properties };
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
	const refs = references(sheets, { collectSettings: true });
	const { requests, owned, definitions, properties } = refs;
	for (const name of included) {
		if (!owned.has(name) && !requests.has(name)) {
			requests.set(name, []);
		}
	}
	const families = Array.from(resolveFamilies(refs, overrides, warn));
	// Module transforms can finish in any order.
	families.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
	const axes = new Set<string>();
	const features = new Set<string>();
	if (families.length) {
		for (const [prop, values] of properties) {
			settings(prop, values, definitions, axes, features);
		}
	}
	return { families, features, axes, definitions };
}
export type Usage = ReturnType<typeof discover>;
