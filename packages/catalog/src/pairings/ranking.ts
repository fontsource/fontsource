import { type Position, setSize } from '@fontsource-utils/formats/pairings';

import { category, type Family, type Profile, type Sheet } from './data.ts';
import type { Scene } from './featured.ts';

// Editorial overrides are directional. The existing recipes remain the curated collection.
export const editorial: {
	heading: string;
	body: string;
	decision: 'pin' | 'exclude' | 'fallback';
	scene?: Scene;
}[] = [
	// A reading companion when a paragraph choice needs replacing, not a pin.
	{ heading: 'fira-code', body: 'fira-sans', decision: 'fallback' },
];

export function decision(heading: string, body: string, scene: Scene) {
	const rules = editorial.filter(
		(r) => r.heading === heading && r.body === body,
	);
	return (rules.find((r) => r.scene === scene) ?? rules.find((r) => !r.scene))
		?.decision;
}

export const display = (f: Profile) =>
	f.classifications.includes('display') ||
	f.classifications.includes('handwriting');
const mono = (f: Profile) => f.classifications.includes('monospace');
const serif = (f: Profile) =>
	f.classifications.includes('serif') ||
	f.classifications.includes('slab-serif');

export function roleMatch(f: Profile, pos: Position, scene: Scene) {
	if (pos === 'body') {
		if (scene === 'Code') {
			return mono(f);
		}
		return !display(f) && !mono(f) && (scene !== 'Product' || !serif(f));
	}
	return !mono(f) && (scene !== 'Product' || !display(f));
}

const sharedTags = (a: Profile, b: Profile) =>
	a.tags.filter((t) => b.tags.includes(t));

export function companionScore(
	anchor: Profile,
	candidate: Profile,
	pos: Position,
	scene: Scene,
) {
	const shared = sharedTags(anchor, candidate);
	const contrast =
		serif(candidate) !== serif(anchor)
			? 2
			: display(candidate) !== display(anchor)
				? 1
				: 0;
	return (
		(roleMatch(candidate, pos, scene) ? 8 : 0) +
		contrast +
		(anchor.scripts[0] && anchor.scripts[0] === candidate.scripts[0] ? 3 : 0) +
		(scene === 'Article' && serif(candidate) ? 1 : 0) +
		Math.min(2, shared.length) +
		shared.length /
			Math.max(1, anchor.tags.length + candidate.tags.length - shared.length)
	);
}

// A tie must not depend on provider or filesystem enumeration order.
export function tieKey(value: string) {
	let key = 0;
	for (const c of value) {
		key = Math.imul(key ^ c.charCodeAt(0), 16777619);
	}
	return key >>> 0;
}

export function sortCandidates(
	anchor: string,
	rows: Candidate[],
	source?: Sheet,
) {
	return rows
		.map((row) => {
			const sheet = row.family.sheets[`${row.weight}.css`];
			const delta = source && sheet && distance(source, sheet);
			const item = delta
				? {
						...row,
						score: row.score + 1 / (1 + (delta.height + delta.width) / 100),
					}
				: row;
			// Sub-point differences aren't precise quality estimates. Resolve near
			// ties consistently for this anchor, not globally.
			return {
				item,
				score: Math.round(item.score * 2) / 2,
				key: tieKey(`${anchor}:${item.family.id}`),
				group: `${category(item.family)}:${display(item.family)}`,
			};
		})
		.sort(
			(a, b) =>
				b.score - a.score ||
				a.key - b.key ||
				a.item.family.id.localeCompare(b.item.family.id),
		);
}

// The first eligible member of each group gets the bonus, not the first
// member of the global pool. A weak match cannot displace a much better one.
function diversify(sorted: ReturnType<typeof sortCandidates>) {
	const seen = new Set<string>();
	return sorted
		.map(({ item, score, group }) => {
			const first = !seen.has(group);
			seen.add(group);
			return { item, score: score + (first ? 0.5 : 0) };
		})
		.sort((a, b) => b.score - a.score)
		.map(({ item }) => item);
}

export function selectCandidates(
	sorted: ReturnType<typeof sortCandidates>,
	eligible: Set<Family>,
) {
	const candidates = diversify(
		sorted.filter(({ item }) => eligible.has(item.family)),
	);
	// Keep the first three. Only widen a uniform set if a different
	// classification is a close match in the next four candidates.
	if (candidates.length > setSize) {
		const group = category(candidates[0].family);
		const last = setSize - 1;
		if (
			candidates.slice(0, setSize).every((c) => category(c.family) === group)
		) {
			const alternative = candidates
				.slice(setSize, setSize * 2)
				.find(
					(c) =>
						category(c.family) !== group &&
						c.score >= candidates[last].score - 0.5,
				);
			if (alternative) {
				candidates.splice(candidates.indexOf(alternative), 1);
				candidates.splice(last, 0, alternative);
			}
		}
	}

	return candidates;
}

export interface Candidate {
	family: Family;
	weight: number;
	score: number;
	editorial?: 'keep' | 'fallback';
}
export function refineEnglish(
	anchor: string,
	target: Position,
	candidates: Candidate[],
) {
	const first = candidates.slice(0, setSize);
	const alternatives = candidates
		.slice(setSize)
		.sort(
			(a, b) =>
				Number(b.editorial === 'fallback') - Number(a.editorial === 'fallback'),
		);
	const chosen: Candidate[] = [];
	for (const candidate of [...first, ...alternatives]) {
		// Compare the same regular Latin probe across families, even when
		// their heading weights differ. Script variants can share a drawing.
		const sheet = candidate.family.sheets['400.css'];
		if (sheet?.metrics && candidate.editorial !== 'keep') {
			const { advances } = sheet.metrics;
			// Advances are in thousandths of an em. Very condensed letters
			// can work in a title but crowd a paragraph at reading size.
			if (
				target === 'body' &&
				advances.reduce((sum, w) => sum + w, 0) < 450 * advances.length
			) {
				continue;
			}
			if (
				chosen.some(({ family }) => {
					const other = family.sheets['400.css'];
					const delta = other && distance(sheet, other);
					return delta?.width === 0 && delta.height === 0;
				})
			) {
				continue;
			}
		}
		chosen.push(candidate);
		if (chosen.length === setSize) {
			break;
		}
	}
	if (chosen.every((c) => first.includes(c))) {
		return;
	}
	// Keep deferred faces as a last resort. Recalculate category bonuses
	// on the visible set so the compact server projection ranks identically.
	const ranked = [...chosen, ...candidates.filter((c) => !chosen.includes(c))];
	return diversify(sortCandidates(anchor, ranked.slice(0, setSize)));
}

function distance(a: Sheet, b: Sheet) {
	const x = a.metrics;
	const y = b.metrics;
	if (
		!x ||
		!y ||
		!x.advances.length ||
		x.advances.length !== y.advances.length
	) {
		return;
	}
	const width =
		x.advances.reduce((n, w, i) => n + Math.abs(w - y.advances[i]), 0) /
		x.advances.length;
	return { width, height: Math.abs(x.x - y.x) + Math.abs(x.cap - y.cap) };
}
