import { planFamily, selectDefinitions } from '@fontsource-utils/distribution';
import { RegistryFamilyDetailSchema } from '@fontsource-utils/formats/views';

import { resolvePublicCharacterDistribution } from './catalog/plan.ts';
import { validateRegistry } from './families/validator.ts';

// The plugin emits CSS directly, so apply the same overlap priority as packages.
export function webPlan(
	family: Parameters<typeof planFamily>[0] & { family: string },
	subsets: Parameters<typeof planFamily>[1],
	kind: 'static' | 'variable',
) {
	const plan = planFamily(family, subsets, kind);
	return {
		...plan.compilation,
		family: family.family,
		// Put the default last for overlapping ranges without changing the
		// fingerprinted registry output planner.
		characters: plan.compilation.characters.toSorted(
			(a, b) =>
				Number(a.subset === plan.output.defaultSubset) -
				Number(b.subset === plan.output.defaultSubset),
		),
	};
}

// Build-time projection. Consumers need neither the checkout nor registry tooling.
export async function webPlans() {
	const { families, subsets } = await validateRegistry();
	const definitions = Object.fromEntries(
		Array.from(subsets, ([id, subset]) => [id, { id, ...subset }]),
	);
	const plans: Array<
		ReturnType<typeof webPlan> & {
			features: string[];
			classifications: string[];
			license: string;
		}
	> = [];
	for (const {
		id,
		provider,
		family,
		characters,
		sources,
		icons,
		licenseText,
	} of families) {
		if (family.status !== 'active') {
			continue;
		}

		const input = {
			id,
			provider,
			family: family.family,
			classifications: family.classifications,
			languages: family.languages,
			symbols: icons && {
				inputModes: icons.inputModes,
				catalogUrl: `/v1/registry/families/${id}/symbols`,
			},
			distribution: RegistryFamilyDetailSchema.shape.distribution.parse({
				...sources,
				characters: resolvePublicCharacterDistribution(characters),
			}),
			sources: family.sources.map(({ sha256, inspection: { axes } }) =>
				axes.length
					? { sha256, type: 'variable' as const, axes }
					: { sha256, type: 'static' as const },
			),
		};
		const selected = selectDefinitions(input, definitions);
		const plan = webPlan(
			input,
			selected,
			sources.variable ? 'variable' : 'static',
		);
		plans.push({
			...plan,
			features: [
				...new Set(
					family.sources.flatMap(({ inspection: { features } }) => [
						...features.gsub,
						...features.gpos,
					]),
				),
			],
			classifications: family.classifications,
			license: licenseText,
		});
	}
	return plans;
}
