import { createHash } from 'node:crypto';

import { packageMetadata } from '../../../api/tests/fixtures/publication.ts';
import { loadVariableFontFixture } from '../../../packages/core/tests/font-fixture.ts';

// One real variable source, a static instance and a variable bundle over the same digits.
export function recursiveFixture() {
	const source = loadVariableFontFixture();
	const sha256 = createHash('sha256').update(source).digest('hex');
	const family = {
		...packageMetadata,
		id: 'recursive',
		family: 'Recursive',
		previewSource: sha256,
		sources: [
			{
				...packageMetadata.sources[0],
				sha256,
				size: source.byteLength,
				type: 'variable',
				weight: { min: 300, max: 1000, default: 300 },
				axes: [{ tag: 'wght', min: 300, max: 1000, default: 300 }],
			},
		],
		distribution: {
			static: [{ weight: 400, style: 'normal', source: sha256 }],
			variable: [{ axisKey: 'wght', style: 'normal', source: sha256 }],
			characters: {
				type: 'subsets',
				defaultSubset: 'latin',
				subsets: [{ id: 'latin', definition: 'latin' }],
			},
		},
	};
	const snapshot = {
		revision: 'a'.repeat(40),
		families: [family],
		subsets: { latin: { id: 'latin', ranges: [['30', '39']] } },
	};
	return { source, sha256, snapshot };
}
