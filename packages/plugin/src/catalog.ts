import { readFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';

import type { FontFace } from '@fontsource-utils/core';
import type { webPlans } from '@fontsource-utils/registry/web-plans';

import { suggestion } from './diagnostics.ts';
import type { Metrics } from './metrics.ts';

export interface Prepared {
	key: string;
	faces: FontFace[];
	base: string;
	hashes: Record<string, string>;
	metrics: NonNullable<Metrics>;
}

export type Plan = Awaited<ReturnType<typeof webPlans>>[number] & {
	prepared?: Prepared;
};
export interface PackedPlan extends Omit<Plan, 'characters' | 'license'> {
	license: number[];
	characters: (Omit<Plan['characters'][number], 'unicodeRange'> & {
		unicodeRange: number;
	})[];
}

function readBlock<T>(name: string): T {
	return JSON.parse(
		brotliDecompressSync(
			readFileSync(new URL(`../dist/${name}.br`, import.meta.url)),
		).toString(),
	);
}

const index = new Map<string, number>(
	JSON.parse(
		readFileSync(new URL('../dist/names.json', import.meta.url), 'utf8'),
	),
);
let strings: string[] | undefined;
const plans = new Map<string, Plan>();

export function suggestFamily(name: string) {
	const match = suggestion(name.toLowerCase(), index.keys());
	return match && lookup(match)?.family;
}

export function lookup(family: string) {
	// "Variable" is a package convention, not part of the registry name.
	const label = family.toLowerCase();
	const name = index.has(label) ? label : label.replace(/ variable$/, '');
	const page = index.get(name);
	if (page === undefined) {
		return;
	}
	if (!plans.has(name)) {
		strings ??= readBlock<string[]>('strings');
		const dictionary = strings;
		for (const { license, characters, ...plan } of readBlock<PackedPlan[]>(
			`plans-${page}`,
		)) {
			plans.set(plan.family.toLowerCase(), {
				...plan,
				license: license.map((id) => dictionary[id]).join('\n\n'),
				characters: characters.map(({ unicodeRange, ...range }) => ({
					...range,
					unicodeRange: dictionary[unicodeRange],
				})),
			});
		}
	}
	return plans.get(name);
}
