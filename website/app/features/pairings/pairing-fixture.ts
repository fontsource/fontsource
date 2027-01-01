import type { FontPairings } from '@fontsource-utils/formats/pairings';
import sans from '@fontsource-variable/ibm-plex-sans/files/ibm-plex-sans-latin-wght-normal.woff2?url';
import mono from '@fontsource-variable/source-code-pro/files/source-code-pro-latin-wght-normal.woff2?url';

const anchor = {
	id: 'source-code-pro',
	name: 'Source Code Pro',
	classification: 'monospace',
	version: '6.0.0',
	weight: 400,
	italic: false,
	variable: true,
	files: [],
};
const other = {
	...anchor,
	id: 'ibm-plex-sans',
	name: 'IBM Plex Sans',
	classification: 'sans-serif',
	weight: 600,
};
const sample = {
	language: 'en',
	text: {
		heading: 'The quiet outdoors',
		body: 'Field notes, walking routes and places to stay a little longer.',
	},
};
export const family: FontPairings = {
	id: anchor.id,
	name: anchor.name,
	defaultRole: 'body',
	heading: {
		...sample,
		anchor: { ...anchor, weight: 600 },
		companions: [{ ...other, weight: 400 }],
	},
	body: { ...sample, anchor, companions: [other] },
};
export const localFaces = `@font-face{font-family:"Pair ibm-plex-sans Variable";font-weight:100 700;src:url("${sans}")}
 @font-face{font-family:"Pair source-code-pro Variable";font-weight:200 900;src:url("${mono}")}`;
