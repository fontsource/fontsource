import { describe, expect, it } from 'vitest';

import {
	isPinnedVersion,
	parseFontTag,
	resolveVersionTag,
} from '../worker/src/features/font-tag.ts';

describe('font tag utilities', () => {
	it.each([
		['abel@latest', { id: 'abel', isVariable: false, version: 'latest' }],
		[
			'recursive:vf@5.2.3',
			{ id: 'recursive', isVariable: true, version: '5.2.3' },
		],
	])('parseFontTag(%s)', (input, expected) => {
		expect(parseFontTag(input)).toEqual(expected);
	});

	it.each([
		['abel@vv6.0.0', 'Invalid font tag: malformed tag'],
		['abel@vV6.0.0-rc.1', 'Invalid font tag: malformed tag'],
		['abel@1.0.0@junk', 'Invalid font tag: malformed tag'],
		[
			'recursive:vf:extra@1.0.0',
			'Invalid font tag: unsupported variable suffix',
		],
		['abel@4.0.0', 'Bad Request. Version tags below @5 are not supported.'],
		['abel@4', 'Bad Request. Version tags below @5 are not supported.'],
	])('parseFontTag(%s) throws', (input, message) => {
		expect(() => parseFontTag(input)).toThrow(message);
	});

	const versions = ['v1.0.0', '1.2.0', '2.0.1'];

	it.each([
		['latest', '2.0.1'],
		['2', '2.0.1'],
		['1.2', '1.2.0'],
		['1.0.0', '1.0.0'],
	])('resolveVersionTag(%s) returns %s', (input, expected) => {
		expect(resolveVersionTag(input, versions)).toBe(expected);
	});

	it.each([
		['1.2.3', true],
		['v1.2.3', true],
		['5.09.0', false],
		['5.0.0-rc.0', false],
		['6.0.0-rc.0', true],
		['v10.0.0-rc.12', true],
		['6.0.01-rc.1', false],
		['6.0.0-rc.01', false],
		['6.0.0-beta-rc.1', false],
		['1.2.3-beta.1', false],
		['1.2.3+meta', false],
		['1.2', false],
		['latest', false],
	] as const)('isPinnedVersion(%s) returns %s', (input, expected) => {
		expect(isPinnedVersion(input)).toBe(expected);
	});
});
