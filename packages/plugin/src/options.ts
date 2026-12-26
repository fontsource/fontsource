import { z } from 'zod';

import type { Families } from '../dist/families.d.ts';
import { lookup, suggestFamily } from './catalog.ts';
import { unsupported } from './diagnostics.ts';
import { select } from './selection.ts';

type Axis = number | [number, number];
type Choices = [
	subset: string,
	feature: string,
	axes: Record<string, Axis>,
	style: 'normal' | 'italic',
	weight: number,
];

export interface FamilyOptions<T extends Choices = Choices> {
	/** Generate this family even when it only appears in runtime content. */
	include?: boolean;
	/** Use the selected reference face's vertical metrics across the family via CSS. */
	metrics?: 'normalize';
	/** Retain layout features; activation is always left to the stylesheet. */
	features?: T[1][] | 'all';
	/** Retain selected variable ranges. A number pins an axis. */
	axes?: T[2];
	subsets?: T[0][];
	/** Limit output to a fixed repertoire, e.g. a logotype. */
	characters?: string;
	styles?: T[3][];
	/** Exact static weights, or the smallest variable range covering them. */
	weights?: T[4][];
	/** Opt in to preloading one unsliced face in Vite-built HTML. */
	preload?: boolean;
}
export interface Options {
	/** Print emitted WOFF2 sizes at build time. */
	report?: boolean;
	/** Also generate these families for runtime-only CSS or markup. */
	include?: (keyof Families | (string & Record<never, never>))[];
	display?: 'auto' | 'swap' | 'block' | 'fallback' | 'optional';
	fallback?: boolean;
	cacheDir?: string;
	offline?: boolean;
	/** Overrides keyed by CSS family name. Use false for locally managed fonts. */
	fonts?: {
		[K in keyof Families]?: FamilyOptions<Families[K]> | false;
	} & Record<string, FamilyOptions | false>;
}

// Shape checks belong at the JS boundary. The selector owns catalog-specific
// checks (supported subsets, style/weight combinations and axis bounds).
const flag = z.boolean('must be true or false');
const axis = z.union([z.number(), z.tuple([z.number(), z.number()])]);
const familySchema = z
	.strictObject({
		include: flag,
		metrics: z.literal('normalize'),
		features: z.union([z.literal('all'), z.array(z.string())]),
		axes: z.record(z.string(), axis),
		subsets: z.array(z.string()).min(1),
		characters: z.string().min(1),
		styles: z.array(z.enum(['normal', 'italic'])).min(1),
		weights: z.array(z.number()).min(1),
		preload: flag,
	})
	.partial();

const schema = z
	.object({
		report: flag,
		fallback: flag,
		offline: flag,
		display: z.enum(['auto', 'swap', 'block', 'fallback', 'optional']),
		include: z.array(z.string()),
		fonts: z.record(z.string(), z.unknown()),
	})
	.partial();

function parse<S extends z.ZodType>(
	schema: S,
	input: unknown,
	prefix = '',
): z.output<S> {
	const result = schema.safeParse(input);
	if (result.success) {
		return result.data;
	}
	const [issue] = result.error.issues;
	if (issue.code === 'unrecognized_keys') {
		unsupported('option', issue.keys[0], Object.keys(familySchema.shape));
	}
	throw new Error(prefix + `${issue.path.join('.')} ${issue.message}`.trim());
}

export function familyOverrides(options: Options) {
	const { fonts = {}, include = [] } = parse(schema, options, 'Fontsource: ');
	const overrides = new Map<string, FamilyOptions | false>();
	// Treat include as a shorthand, not a second source of configuration.
	for (const [family, input] of Object.entries(fonts)) {
		const name = family.toLowerCase();
		if (overrides.has(name)) {
			throw new Error(`Fontsource: duplicate configuration for "${family}"`);
		}
		overrides.set(name, input === false ? false : configure(family, input));
	}
	for (const family of include) {
		const name = family.toLowerCase();
		const config = overrides.get(name) ?? configure(family, {});
		if (config !== false) {
			overrides.set(name, { ...config, include: true });
		}
	}
	return overrides;
}

function configure(family: string, input: unknown): FamilyOptions {
	const plan = lookup(family);
	if (!plan) {
		const hint = suggestFamily(family);
		throw new Error(
			`Fontsource: unknown family "${family}".${hint ? ` Did you mean "${hint}"?` : ''}`,
		);
	}
	try {
		const config = parse(familySchema, input);
		// Check unused overrides, too, before downloading anything.
		select(plan, { axes: new Set(), features: new Set() }, config);
		return config;
	} catch (error) {
		throw new Error(
			`Fontsource: fonts["${plan.family}"]: ${error instanceof Error ? error.message : String(error)}`,
			{ cause: error },
		);
	}
}
