import { loadStaticFontFixture } from '@fontsource-utils/font-fixtures';
import { sha256 as digest } from '@fontsource-utils/formats/content';

import { fixtureSource, packageMetadata } from './publication.ts';

// A single static face covering A and B.
export function abelFixture() {
	const source = loadStaticFontFixture();
	const sha256 = digest(source);
	const family = {
		...structuredClone(packageMetadata),
		id: 'abel',
		family: 'Abel',
		classifications: ['sans-serif'],
		previewSource: sha256,
		sources: [fixtureSource('Abel.ttf', sha256, source.byteLength)],
		distribution: {
			static: [{ weight: 400, style: 'normal', source: sha256 }],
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
		subsets: { latin: { id: 'latin', ranges: [['41', '42']] } },
	};
	return { source, sha256, snapshot };
}
