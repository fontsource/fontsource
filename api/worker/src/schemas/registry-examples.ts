import type {
	RegistryFamiliesSchema,
	RegistryFamilyDetail,
} from '@fontsource-utils/formats/views';
import type { z } from 'zod';

// A compact example based on registry/data/families/google/abel. Omit long
// language lists and abbreviate the license so the source URLs stay readable.
export const sourceHash =
	'8809dcad25318225052f88333e208c5aad4adcb7b2c934c135735ec19aa410b4';
const sourcePath = `/v1/registry/sources/${sourceHash}`;
export const capabilities = {
	glyphCount: 259,
	codepointCount: 248,
	unicodeRange:
		'U+0020-007E, U+00A0-00AC, U+00AE-00FF, U+0127-0129, U+0131-0135, U+0137-0138, U+013F-0144, U+0152-0154, U+0156-0159, U+0160-0161, U+0178, U+017D-017E, U+0192, U+02C6-02C7, U+02D8-02DD, U+0307, U+2013-2014, U+2018-201A, U+201C-201E, U+2020-2022, U+2026, U+2039-203A, U+2044, U+20AC, U+2122, U+2212, U+F6BE, U+F6C3',
	features: { gpos: [], gsub: [] },
	outline: 'glyf' as const,
	colorTables: [],
};

export const family = {
	id: 'abel',
	family: 'Abel',
	provider: 'google',
	status: 'active',
	classifications: ['sans-serif'],
	tags: ['expressive/calm'],
	sourceModified: '2026-09-04',
	axes: [],
	license: {
		id: 'OFL-1.1',
		url: 'https://openfontlicense.org/open-font-license-official-text/',
	},
} satisfies z.infer<typeof RegistryFamiliesSchema>[number];

export const familyDetail = {
	...family,
	provenance: {
		type: 'github',
		repository: 'https://github.com/google/fonts',
		revision: '9437b806936896fa1a8c812e561067a5f30f5933',
	},
	languages: ['en_Latn'],
	primaryLanguage: 'en_Latn',
	primaryScript: 'Latn',
	previewSubset: 'latin',
	license: {
		...family.license,
		text: 'SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007\n…',
	},
	previewSource: sourceHash,
	distribution: {
		static: [{ weight: 400, style: 'normal', source: sourceHash }],
		characters: {
			type: 'subsets',
			defaultSubset: 'latin',
			subsets: [{ id: 'latin', definition: 'latin' }],
		},
	},
	sources: [
		{
			sha256: sourceHash,
			filename: 'Abel-Regular.ttf',
			path: 'ofl/abel/Abel-Regular.ttf',
			format: 'ttf',
			size: 35220,
			downloadUrl: sourcePath,
			previewUrl: `${sourcePath}/preview/1.woff2`,
			capabilitiesUrl: `${sourcePath}/capabilities`,
			type: 'static',
			fontVersion: 'Version 1.003',
			glyphCount: capabilities.glyphCount,
			codepointCount: capabilities.codepointCount,
			weight: 400,
			style: 'normal',
		},
	],
} satisfies RegistryFamilyDetail;
