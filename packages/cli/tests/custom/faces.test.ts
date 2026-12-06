import { describe, expect, it } from 'vitest';
import { customFaces } from '../../src/custom/faces';

const metadata = { weights: [400, 700], styles: ['normal', 'italic'] };
const variants = [
	{ weight: 400, style: 'normal' },
	{ weight: 400, style: 'italic' },
	{ weight: 700, style: 'normal' },
];

describe('custom font faces', () => {
	it('retains the full grid for existing packages', () => {
		expect(customFaces(metadata)).toHaveLength(4);
	});
	it('does not invent a bold italic when explicit variants are present', () => {
		expect(customFaces({ ...metadata, variants })).toEqual(variants);
	});
	it('rejects duplicate or inconsistent variant declarations', () => {
		for (const invalid of [
			[],
			[variants[0], variants[0]],
			[{ weight: 900, style: 'normal' }],
		]) {
			expect(() => customFaces({ ...metadata, variants: invalid })).toThrow();
		}
	});
});
