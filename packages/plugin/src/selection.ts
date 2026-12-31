import type { Plan } from './catalog.ts';
import { unsupported } from './diagnostics.ts';
import type { Usage } from './discover.ts';
import type { FamilyOptions } from './options.ts';

type Target = Plan['targets'][number];

function check<T extends string | number>(
	option: string,
	requested: T[] | undefined,
	available: T[],
) {
	for (const value of requested ?? []) {
		if (!available.includes(value)) {
			unsupported(option, String(value), available.map(String));
		}
	}
}

function variants(
	plan: Plan,
	used: Set<string>,
	{ styles, weights, axes = {} }: FamilyOptions,
): Target[] {
	if (Object.hasOwn(axes, 'wght')) {
		throw new Error('Use weights instead of axes.wght.');
	}
	check(
		'style',
		styles,
		plan.targets.map((t) => t.style),
	);
	const targets = plan.targets.filter(
		(t) => !styles || styles.includes(t.style),
	);
	const fixed = targets.filter((t) => t.type === 'static');
	if (fixed.length) {
		if (Object.keys(axes).length) {
			throw new Error('Static face has no variable axes');
		}
		// When both dimensions are explicit every combination must exist.
		for (const style of styles ?? [undefined]) {
			check(
				style ? `${style} weight` : 'weight',
				weights,
				fixed.filter((t) => !style || t.style === style).map((t) => t.weight),
			);
		}
		return fixed.filter((t) => !weights || weights.includes(t.weight));
	}

	const requested = weights
		? { ...axes, wght: [Math.min(...weights), Math.max(...weights)] }
		: axes;
	// Multiple registry entrypoints can describe the same variable style.
	const variable = targets.filter((t) => t.type === 'variable');
	return Array.from(
		Map.groupBy(variable, (t) => t.style).values(),
		([target]) => {
			if (weights && !target.axes.wght) {
				throw new Error('This variable font has no weight axis. Omit weights.');
			}
			const retained = Object.fromEntries(
				Object.entries(target.axes).filter(
					([tag]) => tag === 'wght' || used.has(tag) || !target.axes.wght,
				),
			);
			for (const [tag, bounds] of Object.entries(requested)) {
				if (!Object.hasOwn(target.axes, tag)) {
					unsupported(
						'axis',
						tag,
						Object.keys(target.axes).filter((axis) => axis !== 'wght'),
					);
				}
				const source = target.axes[tag];
				const [min, max] =
					typeof bounds === 'number' ? [bounds, bounds] : bounds;
				if (min < source.min || max > source.max || min > max) {
					throw new Error(
						`Unsupported ${tag === 'wght' ? 'weight' : tag} range: ${min}–${max}. Supported: ${source.min}–${source.max} (${target.style}).`,
					);
				}
				retained[tag] = {
					min,
					max,
					default: Math.min(max, Math.max(min, source.default)),
				};
			}
			return { ...target, axisKey: 'full', axes: retained };
		},
	);
}

// Prefer browser-selectable slices over a second whole CJK import.
export function browserFaces(plan: Plan) {
	const sliced = new Set(
		plan.characters.filter((c) => c.sliceIndex).map((c) => c.subset),
	);
	return (face: { subset: string; sliceIndex?: number }) =>
		!!face.sliceIndex || !sliced.has(face.subset);
}

export function select(
	plan: Plan,
	usage: Pick<Usage, 'features' | 'axes'>,
	options: FamilyOptions,
) {
	const { subsets, features, characters } = options;
	if (subsets && characters !== undefined) {
		throw new Error('Choose subsets or characters, not both');
	}
	if (features !== 'all') {
		check('feature', features, plan.features);
	}
	const keep = plan.features.filter(
		(tag) =>
			features === 'all' || features?.includes(tag) || usage.features.has(tag),
	);
	check(
		'subset',
		subsets,
		plan.characters.map((c) => c.subset),
	);
	const selections = plan.characters
		.filter(browserFaces(plan))
		.filter((c) => !subsets || subsets.includes(c.subset));
	if (!selections.length && !characters) {
		throw new Error('Empty character selection');
	}
	const targets = variants(plan, usage.axes, options);
	if (!targets.length) {
		throw new Error('No matching variants');
	}
	return {
		id: plan.id,
		family: plan.family,
		axisDefaults: plan.axisDefaults,
		featureSettings: {
			...plan.featureSettings,
			...Object.fromEntries(keep.map((tag) => [tag, true])),
		},
		targets,
		characters: characters ?? selections,
		standardLatin: !characters && plan.standardLatin,
		// Adjust coverage against the whole family before filtering to a subset.
		coverage: subsets && plan.standardLatin ? plan.characters : undefined,
		includeRemainingCharacters:
			!subsets && characters === undefined && plan.includeRemainingCharacters,
	};
}
