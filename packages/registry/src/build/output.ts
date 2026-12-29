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
	const entrypoints = plan.output.legacyImports
		? withLegacyImports(plan.compilation.id, plan.output.kind, entries)
		: entries;
	return { faces, entrypoints };
}
