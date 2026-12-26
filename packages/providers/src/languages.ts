import { UnicodeSet } from '@ayuhito/unicode-set';
import * as css from '@ayuhito/unicode-set/css';

type Requirements = Record<string, { requiredCodepoints?: number[] }>;

export function languageRequirements(catalog: Requirements) {
	return Object.keys(catalog)
		.sort()
		.flatMap((id) => {
			const points = catalog[id].requiredCodepoints;
			return points?.length
				? [{ id, points, required: new UnicodeSet(points) }]
				: [];
		});
}

export const createLanguageMatcher = (catalog: Requirements) => {
	const requirements = languageRequirements(catalog);
	return (sources: readonly { inspection: { unicodeRange: string } }[]) => {
		// A language must be supported by every face, not just their union.
		const ranges = new Set(
			sources.map(({ inspection }) => inspection.unicodeRange),
		);
		if (!ranges.size) {
			return [];
		}
		const common = Array.from(ranges, css.parse).reduce((a, b) =>
			a.intersection(b),
		);
		const matches: string[] = [];
		for (const { id, points, required } of requirements) {
			// Reject absent high codepoints before scanning the face's ranges.
			if (
				common.has(points[points.length - 1]) &&
				common.isSupersetOf(required)
			) {
				matches.push(id);
			}
		}
		return matches;
	};
};
