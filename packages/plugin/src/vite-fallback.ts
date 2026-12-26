import type { Declaration } from 'postcss';

import { digest } from './cache.ts';
import {
	type Overrides,
	references,
	resolveFamilies,
	type Sheet,
	type Use,
} from './discover.ts';
import { hasTextFallback } from './metrics.ts';

// Until the whole graph is known, a missing binding must compute to exactly
// the authored family. Scope by property so unused theme tokens stay inert.
function binding(name: string, decl: Declaration) {
	const prop = decl.prop.startsWith('--') ? decl.prop : '';
	return `--fontsource-${digest(`${name}\0${prop}`).slice(0, 12)}`;
}

export function deferFallbacks(sheet: Sheet, overrides: Overrides) {
	const { requests } = references([sheet], true);
	let changed = false;
	for (const { name, plan, uses } of resolveFamilies(requests, overrides)) {
		if (!hasTextFallback(plan)) {
			continue;
		}
		for (const { decl, start, end } of uses) {
			const value = decl.value;
			decl.value = `${value.slice(0, start)}var(${binding(name, decl)}, ${value.slice(start, end)})${value.slice(end)}`;
			changed = true;
		}
	}
	return changed;
}

export function bindFallback(family: string, stack: string, uses: Use[]) {
	const keys = new Set(
		uses.map(({ decl }) => binding(family.toLowerCase(), decl)),
	);
	return [...keys]
		.sort()
		.map((key) => `:root { ${key}: ${JSON.stringify(family)}, ${stack}; }\n`)
		.join('');
}
