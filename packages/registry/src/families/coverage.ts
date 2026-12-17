import { ok as assert } from 'node:assert/strict';

import type { UnicodeSet } from '@ayuhito/unicode-set';
import {
	codepointHex,
	isVariationSelector,
} from '@fontsource-utils/core/unicode';

import type { Family } from './schema.ts';

export function sampleCodepoints(sampleText: Family['sampleText']) {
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
	coverage: UnicodeSet,
) {
	for (const codepoint of sample) {
		assert(
			coverage.has(codepoint),
			`${id} sample text contains U+${codepointHex(codepoint)} missing from ${path}`,
		);
	}
}
