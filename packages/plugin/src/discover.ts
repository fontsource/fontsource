import type { Declaration, Root } from 'postcss';

import { lookup, type Plan, suggestFamily } from './catalog.ts';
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

type Use = NonNullable<ReturnType<typeof primary>>;
interface Request {
	plan: Plan;
	config: FamilyOptions;
	uses: Use[];
}

export type Warn = (message: string, decl: Declaration) => void;
export type Usage = ReturnType<typeof discover>;

export function discover(
	sheets: Iterable<Sheet>,
	overrides: ReadonlyMap<string, FamilyOptions | false>,
	mode: 'bindings' | 'preload' | 'render',
	warn?: Warn,
) {
	const variables: Declaration[] = [];
	const properties: Declaration[] = [];
	const pending = new Map<Declaration, boolean>();
	const axes = new Set<string>();
	const features = new Set<string>();
	for (const sheet of sheets) {
		for (const { decl, face } of sheet) {
			if (decl.prop.startsWith('--')) {
				variables.push(decl);
				if (mode === 'bindings') {
					pending.set(decl, false);
				}
			} else {
				if (/^font(?:-family)?$/i.test(decl.prop)) {
					pending.set(decl, face);
				}
				if (mode === 'render' && !face) {
					properties.push(decl);
				}
			}
		}
	}
	const definitions = Map.groupBy(variables, (decl) => decl.prop);
	const owned = new Set<string>();
	const references: Use[] = [];
	// Traversing the live map follows each referenced declaration once.
	function reference(name: string) {
		for (const def of definitions.get(name) ?? []) {
			pending.set(def, false);
		}
	}
	for (const [decl, face] of pending) {
		const use = primary(decl, axes, reference);
		if (!use?.label) {
			continue;
		}
		if (face) {
			owned.add(use.label.toLowerCase());
		} else {
			references.push(use);
		}
	}
	const requests = Map.groupBy(references, (use) => use.label.toLowerCase());
	if (mode !== 'bindings') {
		for (const [name, config] of overrides) {
			if (config !== false && config.include && !requests.has(name)) {
				requests.set(name, []);
			}
		}
	}
	const families = new Map<string, Request>();
	for (const [name, uses] of requests) {
		if (owned.has(name) || overrides.get(name) === false) {
			continue;
		}
		const plan = lookup(name);
		if (!plan) {
			const match =
				warn && uses.length && name.length >= 5 && suggestFamily(name);
			if (match) {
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
			families.set(name, { plan, config, uses });
		}
	}
	if (families.size) {
		for (const decl of properties) {
			settings(decl, definitions, axes, features);
		}
	}
	return { families, axes, features };
}
