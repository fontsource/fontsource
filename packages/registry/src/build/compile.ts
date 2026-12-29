import * as css from '@ayuhito/unicode-set/css';
import { compileFont, type FontContext } from '@fontsource-utils/core';

import type { planFamily } from './family.ts';

export async function compileFamily(
	context: FontContext,
	plan: ReturnType<typeof planFamily>,
	sources: ReadonlyMap<string, Uint8Array>,
) {
	const { outlineTargets, ...result } = await compileFont(context, {
		...plan,
		characters: plan.characters.map(({ unicodeRange, ...selection }) => ({
			...selection,
			codepoints: css.parse(unicodeRange),
		})),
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
