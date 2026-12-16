import fontUrl from '@fontsource-variable/ibm-plex-sans/files/ibm-plex-sans-latin-wght-normal.woff2?url';

import type { PreviewEditorProps } from '@/components/font-page/FamilyPreviewState';
import type { FontPageMetadata } from '@/utils/font-package';
import type { RegistrySource } from '@/utils/registry';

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
const source: RegistrySource = {
	type: 'variable',
	sha256: 'a'.repeat(64),
	filename: 'IBMPlexSans.ttf',
	path: 'IBMPlexSans.ttf',
	format: 'ttf',
	size: 129920,
	downloadUrl: new URL(fontUrl, document.baseURI).href,
	previewUrl: new URL(fontUrl, document.baseURI).href,
	capabilitiesUrl: '/capabilities.json',
	fontVersion: '1.0',
	glyphCount: 566,
	codepointCount: 191,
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
			sampleText: { short: 'The quick brown fox jumps over the lazy dog.' },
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
		languages: ['en_Latn'],
		designer: 'IBM',
		provenance: { type: 'registry' },
		sources: [source],
		previewSource: source.sha256,
		sampleText: { short: 'The quick brown fox jumps over the lazy dog.' },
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
