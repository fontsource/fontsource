import fontUrl from '@fontsource-variable/ibm-plex-sans/files/ibm-plex-sans-latin-wght-normal.woff2?url';

import type { PreviewEditorProps } from '@/components/font-page/FamilyPreviewState';
import specimens from '@/generated/specimens.json' with { type: 'json' };
import type { FontPageMetadata } from '@/utils/font-package';
import { previewText } from '@/utils/preview-text';
import { getOpenTypeTags, type RegistrySource } from '@/utils/registry';

export const metadata: FontPageMetadata = {
	id: 'ibm-plex-sans',
	family: 'IBM Plex Sans',
	weights: [100, 200, 300, 400, 500, 600, 700],
	category: 'sans-serif',
	styles: ['normal'],
	variable: true,
	version: '5.3.1',
	defSubset: 'latin',
	source: 'https://github.com/IBM/plex',
	lastModified: '2025-03-01',
};

export const cards = [
	{ ...metadata, fontFamily: 'IBM Plex Sans Variable' },
	{
		...metadata,
		id: 'source-code-pro',
		family: 'Source Code Pro',
		fontFamily: 'Source Code Pro Variable',
	},
];

const source: RegistrySource = {
	type: 'variable',
	sha256: 'a'.repeat(64),
	filename: 'IBMPlexSans.ttf',
	path: 'IBMPlexSans.ttf',
	format: 'ttf',
	size: 129920,
	previewUrl: new URL(fontUrl, document.baseURI).href,
	fontVersion: '1.0',
	style: 'normal',
	weight: { default: 400, min: 100, max: 700 },
	axes: [
		{ tag: 'wght', min: 100, max: 700, default: 400 },
		{ tag: 'wdth', min: 75, max: 100, default: 100 },
	],
};
export const family: PreviewEditorProps = {
	metadata,
	previewStylesheet: 'data:text/css,',
	subsetText: previewText.language.fallback,
	capabilitySource: source,
	variable: {
		family: metadata.family,
		axes: {
			wght: { min: '100', max: '700', default: '400', step: '1' },
			wdth: { min: '75', max: '100', default: '100', step: '0.1' },
		},
	},
	languages: [
		{
			id: 'en_Latn',
			language: 'en',
			name: 'English',
			script: 'Latn',
			sampleText: {
				short: previewText.language.fallback,
				long: specimens.en_Latn.paragraph,
			},
		},
		{
			id: 'fr_Latn',
			language: 'fr',
			name: 'French',
			autonym: 'Français',
			script: 'Latn',
			sampleText: {
				short: specimens.fr_Latn.title,
				long: specimens.fr_Latn.paragraph,
			},
		},
		{
			id: 'es_Latn',
			language: 'es',
			name: 'Spanish',
			autonym: 'Español',
			script: 'Latn',
			sampleText: {
				short: specimens.es_Latn.title,
				long: specimens.es_Latn.paragraph,
			},
		},
	],
	registry: {
		id: metadata.id,
		family: metadata.family,
		provider: 'google',
		status: 'active',
		classifications: ['sans-serif'],
		tags: [],
		sourceModified: metadata.lastModified,
		axes: ['wght', 'wdth'],
		languages: ['en_Latn', 'fr_Latn', 'es_Latn'],
		designer: 'IBM',
		provenance: { type: 'registry' },
		sources: [source],
		previewSource: source.sha256,
		license: {
			id: 'OFL-1.1',
			url: 'https://openfontlicense.org',
			text: 'SIL Open Font License 1.1',
		},
		distribution: {
			characters: { type: 'all' },
			variable: [
				{ axisKey: 'standard', style: 'normal', source: source.sha256 },
			],
		},
	},
	capabilities: {
		glyphCount: 566,
		codepointCount: 191,
		unicodeRange: 'U+0020-007E,U+00A0-00FF',
		features: { gsub: ['liga', 'onum', 'smcp', 'tnum'], gpos: ['kern'] },
		outline: 'glyf',
		colorTables: [],
	},
};

export const about = {
	classifications: [{ id: 'sans-serif' as const, label: 'Sans Serif' }],
	tags: [],
	introduction: {
		__html:
			'<p>IBM Plex Sans is an open-source sans serif family distributed by Fontsource.</p>',
	},
	story: undefined,
	specimenText: metadata.family,
	weightSpecimenText: metadata.family,
	featureTags: getOpenTypeTags(family.capabilities),
	languages: family.languages.map(
		({ id, name, script, autonym, preferredName }) => ({
			id,
			name,
			script,
			autonym,
			preferredName,
		}),
	),
};
