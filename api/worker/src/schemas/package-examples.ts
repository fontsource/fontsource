import type { PackageOutputManifest } from '@fontsource-utils/formats/package-output';
import { preparedArtifactUrl } from '@fontsource-utils/formats/prepared-artifacts';

import { familyDetail } from './registry-examples.ts';

export const fontFile = 'abel-latin-400-normal.woff2';
export const stylesheet = `@font-face { font-family: "Abel"; font-style: normal; font-weight: 400; font-display: swap; src: url(./files/${fontFile}) format("woff2"); }\n`;
const cssFile = {
	size: stylesheet.length,
	sha256: '268e224a36224098361a01946e23db5ce7c507b29d976a46c63227833e7ca5a7',
};
export const manifest = {
	schemaVersion: 1,
	family: 'Abel',
	sourceModified: familyDetail.sourceModified,
	entrypoints: { 'index.css': [0], '400.css': [0] },
	faces: [
		{
			isVariable: false,
			sliceIndex: 0,
			style: 'normal',
			weight: 400,
			subset: 'latin',
			unicodeRange: 'U+0000-00FF',
			sources: [{ filename: fontFile, format: 'woff2' }],
		},
	],
} satisfies PackageOutputManifest;

// Local archive plan at c42536a. File sizes and checksums illustrate the
// abbreviated example using the Abel fixture, not a production integrity pin.
export const artifact =
	'af658892bbda801283d3b49508bc9fcf16d9a1c70f231c8097409d731f2082e7';
const base = preparedArtifactUrl('abel', 'static', artifact);
export const prepared = {
	schemaVersion: 1 as const,
	id: 'abel',
	kind: 'static' as const,
	artifact,
	profile: 'web-1',
	metadata: familyDetail,
	manifest,
	files: [
		{
			path: 'index.css',
			...cssFile,
		},
		{
			path: '400.css',
			...cssFile,
		},
		{
			path: `files/${fontFile}`,
			size: 9588,
			sha256:
				'8bea498aed7cc1366e8b966e467b98219c803107d728eab8a6c4c9b045def699',
		},
	].map((file) => ({ ...file, url: `${base}/${file.path}` })),
};
