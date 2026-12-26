import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { RegistryFamilyDetailSchema } from '@fontsource-utils/formats/views';

import { type FamilyPlan, planFamily, requiredDefinitions } from '@fontsource-utils/distribution';
import { resolvePublicCharacterDistribution } from './catalog/plan.ts';
import { registryData } from './data.ts';
import { validateRegistry } from './families/validator.ts';

// Build-time projection. Consumers need neither the checkout nor registry tooling.
export async function webPlans() {
	const { families, subsets } = await validateRegistry();
	const plans: Array<
		FamilyPlan['compilation'] & {
			family: string;
			features: string[];
			classifications: string[];
			license: string;
		}
	> = [];
	for (const { id, provider, family, characters, sources, icons } of families) {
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
		const selected = Object.fromEntries(
			Array.from(requiredDefinitions(input), (key) => {
				const value = subsets.get(key);
				if (!value) {
					throw new Error(`${id}: unknown subset ${key}`);
				}
				return [key, { id: key, ...value }];
			}),
		);
		const plan = planFamily(
			input,
			selected,
			sources.variable ? 'variable' : 'static',
		);
		plans.push({
			...plan.compilation,
			family: family.family,
			features: [
				...new Set(
					family.sources.flatMap(({ inspection: { features } }) => [
						...features.gsub,
						...features.gpos,
					]),
				),
			],
			classifications: family.classifications,
			license: await readFile(
				join(registryData, 'families', provider, id, 'license.txt'),
				'utf8',
			),
		});
	}
	return plans;
}
