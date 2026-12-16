import { ok as assert } from 'node:assert/strict';

import {
	codepointHex,
	isVariationSelector,
	supportsCodepoint,
} from '@fontsource-utils/core/unicode';

import type { Family } from './schema.ts';

export function sampleCodepoints(sampleText: Family['sampleText']) {
	// Array.from iterates Unicode code points rather than UTF-16 code units.
	return new Set(
		Array.from(Object.values(sampleText ?? {}).join(''))
			.filter((character) => character.trim())
			.map((character) => character.codePointAt(0) as number)
			.filter((codepoint) => !isVariationSelector(codepoint)),
	);
}

export function assertSampleCoverage(
	id: string,
	path: string,
	sample: ReadonlySet<number>,
	coverage: Parameters<typeof supportsCodepoint>[0],
) {
	for (const codepoint of sample) {
		assert(
			supportsCodepoint(coverage, codepoint),
			`${id} sample text contains U+${codepointHex(codepoint)} missing from ${path}`,
		);
	}
}
