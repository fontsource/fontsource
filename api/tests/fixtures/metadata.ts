import type {
	FontCatalog,
	SourceFontMetadata,
	VariableAxes,
} from '@fontsource-utils/formats/catalog';

export const staticMetadata: SourceFontMetadata = {
	id: 'abel',
	family: 'Abel',
	subsets: ['latin'],
	weights: [400],
	styles: ['normal'],
	defSubset: 'latin',
	variable: false,
	lastModified: '2024-01-01',
	version: 'v1',
	category: 'sans-serif',
	license: {
		type: 'OFL-1.1',
		url: 'https://example.com/ofl',
		attribution: 'Example',
	},
	source: 'https://example.com',
	type: 'google',
	unicodeRange: {
		latin: 'U+0000-00FF',
	},
};

export const variableAxes: VariableAxes = {
	MONO: { default: '0', min: '0', max: '1', step: '1' },
};
export const variableMetadata: SourceFontMetadata = {
	...structuredClone(staticMetadata),
	id: 'recursive',
	family: 'Recursive',
	variable: variableAxes,
	lastModified: '2024-01-02',
};

export const slantedMetadata: SourceFontMetadata = {
	...structuredClone(staticMetadata),
	id: 'slanted',
	family: 'Slanted',
	variable: {
		MONO: { default: '0', min: '0', max: '1', step: '0.01' },
		slnt: { default: '0', min: '-15', max: '0', step: '1' },
		wght: { default: '400', min: '300', max: '900', step: '1' },
	},
	lastModified: '2024-01-04',
};

export const testCatalog: FontCatalog = {
	abel: staticMetadata,
	recursive: variableMetadata,
	familypack: {
		...structuredClone(staticMetadata),
		id: 'familypack',
		family: 'Family Pack',
		subsets: ['latin', 'latin-ext'],
		weights: [400, 700],
		lastModified: '2024-01-03',
		unicodeRange: {
			latin: 'U+0000-00FF',
			'latin-ext': 'U+0100-024F',
		},
	},
};

export const testAxisRegistry = {
	MONO: {
		name: 'Monospace',
		description: 'Monospace axis',
		min: 0,
		max: 1,
		default: 0,
		precision: 1,
	},
};

export const testVersions = {
	abel: {
		latest: '5.0.0',
		static: ['5.0.0'],
	},
	recursive: {
		latest: '5.0.0',
		static: ['5.0.0'],
		latestVariable: '5.0.0',
		variable: ['5.0.0'],
	},
	familypack: {
		latest: '5.0.0',
		static: ['5.0.0'],
	},
};
