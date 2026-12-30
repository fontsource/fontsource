import * as css from '@ayuhito/unicode-set/css';
import { compileFaces, type FontContext } from '@fontsource-utils/core';

import { latinCoverage } from './coverage.ts';
import type { FamilyPlan } from './family.ts';

export async function compileFamily(
	context: FontContext,
	plan: FamilyPlan['compilation'],
	sources: ReadonlyMap<string, Uint8Array>,
) {
	const characters = plan.characters.map(({ unicodeRange, ...selection }) => ({
		...selection,
		codepoints: css.parse(unicodeRange),
	}));
	const { outlineTargets, ...result } = await compileFaces(context, {
		...plan,
		characters: plan.standardLatin
			? (coverage) => latinCoverage(characters, coverage)
			: characters,
		targets: plan.targets.map((target) => {
			const source = sources.get(target.source);
			if (!source) {
				throw new Error(`${plan.id}: missing source ${target.source}`);
			}
			return { ...target, source };
		}),
	});
	const outlinePreviews = outlineTargets?.map((i) => plan.targets[i].source);
	return {
		...result,
		...(outlinePreviews && { outlinePreviews: [...new Set(outlinePreviews)] }),
	};
}
