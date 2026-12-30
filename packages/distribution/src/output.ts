import type { FontFace } from '@fontsource-utils/core';
import { planBuildEntrypoints } from '@fontsource-utils/core/css';

import type { FamilyPlan } from './family.ts';
import { withLegacyImports } from './v5-imports.ts';

// A reused manifest may have a different default. Restore declaration order
// within each target before preferring the current default. Keep extra last.
function orderFaces({ compilation, output }: FamilyPlan, faces: FontFace[]) {
	// Later rules win overlaps. Numbered slices start before named faces.
	const order = compilation.characters.toSorted(
		(a, b) =>
			Number(a.subset === output.defaultSubset) -
			Number(b.subset === output.defaultSubset),
	);
	const key = (face: { subset: string; sliceIndex?: number }) =>
		`${face.subset}:${face.sliceIndex ?? 0}`;
	const rank = new Map(order.map((selection, i) => [key(selection), i]));
	const priority = (face: FontFace) => rank.get(key(face)) ?? order.length;
	const targets = Map.groupBy(faces, (face) =>
		JSON.stringify([
			face.axisKey ?? face.weight,
			face.variantStyle ?? face.style,
		]),
	);
	return [...targets.values()].flatMap((group) =>
		group.sort((a, b) => priority(a) - priority(b)),
	);
}

/** Plan new output from actual faces, never from a previous release's imports. */
export function planOutput(plan: FamilyPlan, compiled: FontFace[]) {
	const faces = orderFaces(plan, compiled);
	const entries = planBuildEntrypoints(faces, plan.compilation);
	// Automatic packages use the first face as their metadata default. Prefer
	// Latin in the stylesheet without changing that inventory or direct imports.
	if (!plan.output.defaultSubset) {
		const priority = (index: number) => {
			const { subset } = faces[index];
			return subset === 'extra' ? 2 : Number(subset === 'latin');
		};
		for (const indices of Object.values(entries)) {
			indices.sort((a, b) => priority(a) - priority(b));
		}
	}
	const entrypoints = plan.output.legacyImports
		? withLegacyImports(plan.compilation.id, plan.output.kind, entries)
		: entries;
	return { faces, entrypoints };
}
