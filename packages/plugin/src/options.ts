import { z } from 'zod';

import type { Aliased, Axis, Families } from '../dist/families.d.ts';
import { lookup, suggestFamily } from './catalog.ts';
import { unsupported } from './diagnostics.ts';
import { select } from './selection.ts';

type Adapter = 'vite' | 'postcss';
// Keep fallback types assignable without adding their literals to the
// completions from a matched family (e.g. italic for a normal-only font).
type Unlisted<T extends string> = T & Record<never, never>;
type Choices = [
	subset: string,
	feature: string,
	axes: Record<string, Axis>,
	style: Unlisted<'normal' | 'italic'>,
	weight: number,
];

export interface FamilyOptions<T extends Choices = Choices> {
	/** Use the selected reference face's vertical metrics across the family via CSS. */
	metrics?: 'normalize';
	/** Retain layout features; activation is always left to the stylesheet. */
	features?: T[1][] | 'all';
	/** Retain other design axes, e.g. `opsz`. Set weight with `weights`. */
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
type Override<T extends Choices, A extends Adapter> =
	| false
	| (A extends 'vite' ? FamilyOptions<T> : Omit<FamilyOptions<T>, 'preload'>);

// Only suggest canonical names. Once a key is typed, match its case and
// package alias just as the runtime catalog does.
type Canonical = { [K in keyof Families as Lowercase<K>]: Families[K] };
type Variables = { [K in Aliased as `${Lowercase<K>} variable`]: Families[K] };
interface ByName extends Canonical, Variables, Record<string, Choices> {}

export interface Options<
	A extends Adapter = 'vite',
	Name extends string = string,
> {
	/** Show emitted sizes, where fonts came from and the cache directory at build time. */
	report?: boolean;
	/** Generate these families even without CSS references, e.g. for CMS content. */
	include?: (keyof Families | Unlisted<string>)[];
	display?: 'auto' | 'swap' | 'block' | 'fallback' | 'optional';
	fallback?: boolean;
	/** Persistent build cache. Defaults to node_modules/.cache/fontsource. */
	cacheDir?: string;
	/** Forbid font downloads. Restore a warm cache after installing dependencies. */
	offline?: boolean;
	/** Customize discovered or included families. Use false to manage a font yourself. */
	fonts?: {
		[K in keyof Families]?: Override<Families[K], A>;
	} & {
		// Don't offer the empty key being edited as a family completion.
		[K in Name]?: K extends '' ? never : Override<ByName[Lowercase<K>], A>;
	};
}

// Shape checks belong at the JS boundary. The selector owns catalog-specific
// checks (supported subsets, style/weight combinations and axis bounds).
const flag = z.boolean('must be true or false');
const axis = z.union([z.number(), z.tuple([z.number(), z.number()])]);
const familySchema = z
	.strictObject({
		metrics: z.literal('normalize'),
		features: z.union([z.literal('all'), z.array(z.string())]),
		axes: z.record(z.string(), axis),
		subsets: z.array(z.string()).min(1),
		characters: z.string().min(1),
		styles: z.array(z.enum(['normal', 'italic'])).min(1),
		weights: z.array(z.number()).min(1),
	})
	.partial();
const viteFamilySchema = familySchema.extend({ preload: flag.optional() });

const optionsSchema = z
	.strictObject({
		cacheDir: z.string().min(1),
		report: flag,
		fallback: flag,
		offline: flag,
		display: z.enum(['auto', 'swap', 'block', 'fallback', 'optional']),
		include: z.array(z.string()),
		fonts: z.record(z.string(), z.unknown()),
	})
	.partial();

const postcssSchema = optionsSchema.extend({
	outputDir: z.string().min(1).optional(),
	publicPath: z.string().optional(),
});

function parse<S extends z.ZodObject>(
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
		const [key] = issue.keys;
		if (key === 'include') {
			throw new Error('List runtime families in the top-level include array.');
		}
		if (key === 'preload') {
			throw new Error(
				`${prefix}preload is only supported on a family in the Vite adapter.`,
			);
		}
		unsupported('option', key, Object.keys(schema.shape), prefix);
	}
	throw new Error(prefix + `${issue.path.join('.')} ${issue.message}`.trim());
}

export function resolveOptions(config: unknown, adapter: Adapter) {
	const schema = adapter === 'vite' ? optionsSchema : postcssSchema;
	const {
		fonts = {},
		include = [],
		...options
	} = parse(schema, config, 'Fontsource: ');
	const overrides = new Map<string, FamilyOptions | false>();
	const included = new Set<string>();
	for (const [family, input] of Object.entries(fonts)) {
		const name = family.toLowerCase();
		if (overrides.has(name)) {
			throw new Error(`Fontsource: duplicate configuration for "${family}"`);
		}
		overrides.set(
			name,
			input === false ? false : configure(family, input, adapter),
		);
	}
	for (const family of include) {
		const name = family.toLowerCase();
		// An inclusion isn't an override: package aliases must still inherit
		// the canonical family's options, including an explicit opt-out.
		const config =
			overrides.get(name) ??
			overrides.get(requirePlan(family).family.toLowerCase());
		if (config !== false) {
			included.add(name);
		}
	}
	return { options, overrides, included };
}

function requirePlan(family: string) {
	const plan = lookup(family);
	if (!plan) {
		const hint = suggestFamily(family);
		throw new Error(
			`Fontsource: unknown family "${family}".${hint ? ` Did you mean "${hint}"?` : ''}`,
		);
	}
	return plan;
}

function configure(
	family: string,
	input: unknown,
	adapter: Adapter,
): FamilyOptions {
	const plan = requirePlan(family);
	try {
		const config = parse(
			adapter === 'vite' ? viteFamilySchema : familySchema,
			input,
		);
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
