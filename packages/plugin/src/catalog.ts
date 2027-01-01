import { readFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';

import type { FontFace } from '@fontsource-utils/core';
import type { webPlans } from '@fontsource-utils/registry/web-plans';
import { z } from 'zod';

import { suggestion } from './diagnostics.ts';
import type { Metrics } from './metrics.ts';

export interface Prepared {
	key: string;
	packageName: string;
	faces: FontFace[];
	base: string;
	hashes: Record<string, string>;
	metrics: NonNullable<Metrics>;
}

export type Plan = Awaited<ReturnType<typeof webPlans>>[number] & {
	prepared?: Prepared;
};
export interface PackedPlan extends Omit<Plan, 'characters' | 'license'> {
	alias?: boolean;
	license: number[];
	characters: (Omit<Plan['characters'][number], 'unicodeRange'> & {
		unicodeRange: number;
	})[];
}

// These pages ship with the plugin. Check their envelope, not every glyph.
const pageSchema = z.array(
	z.custom<PackedPlan>(
		(plan) =>
			typeof plan === 'object' &&
			plan !== null &&
			'family' in plan &&
			'targets' in plan,
	),
);
function readBlock(name: string): unknown {
	const data: unknown = JSON.parse(
		brotliDecompressSync(
			readFileSync(new URL(`../dist/${name}.br`, import.meta.url)),
		).toString(),
	);
	return data;
}

const index = new Map<string, number>(
	z
		.array(z.tuple([z.string(), z.number()]))
		.parse(
			JSON.parse(
				readFileSync(new URL('../dist/names.json', import.meta.url), 'utf8'),
			),
		),
);
let strings: string[] | undefined;
const plans = new Map<string, Plan>();

export function suggestFamily(name: string) {
	const match = suggestion(name.toLowerCase(), index.keys());
	return match && lookup(match)?.family;
}

export function lookup(family: string) {
	// A suffix can locate a page, but only the catalog can grant an alias.
	const label = family.toLowerCase();
	const name = index.has(label) ? label : label.replace(/ variable$/, '');
	const page = index.get(name);
	if (page === undefined) {
		return;
	}
	if (!plans.has(name)) {
		strings ??= z.array(z.string()).parse(readBlock('strings'));
		const dictionary = strings;
		const entries = pageSchema.parse(readBlock(`plans-${page}`));
		for (const { alias, license, characters, ...plan } of entries) {
			const resolved = {
				...plan,
				license: license.map((id) => dictionary[id]).join('\n\n'),
				characters: characters.map(({ unicodeRange, ...range }) => ({
					...range,
					unicodeRange: dictionary[unicodeRange],
				})),
			};
			const key = plan.family.toLowerCase();
			plans.set(key, resolved);
			if (alias) {
				plans.set(`${key} variable`, resolved);
			}
		}
	}
	return plans.get(label);
}
