import { sha256 } from '@fontsource-utils/formats/content';
import type { PackageOutputManifest } from '@fontsource-utils/formats/package-output';
import { PreparedArtifactSchema } from '@fontsource-utils/formats/prepared-artifacts';
import type { RegistryFamilyDetail } from '@fontsource-utils/formats/views';

export const publishedPackages = {
	abel: { static: '5.0.0' },
	recursive: { static: '5.0.0', variable: '5.0.0' },
	'new-math': { static: '6.0.0' },
	'variable-only': { variable: '6.0.1' },
};

export function fixtureSource(filename: string, sha256: string, size: number) {
	return {
		sha256,
		filename,
		path: filename,
		format: 'ttf',
		size,
		downloadUrl: `/v1/registry/sources/${sha256}`,
		capabilitiesUrl: `/v1/registry/sources/${sha256}/capabilities`,
		fontVersion: null,
		glyphCount: 1,
		codepointCount: 1,
		style: 'normal',
		type: 'static',
		weight: 400,
	} satisfies RegistryFamilyDetail['sources'][number];
}

const source = '2'.repeat(64);
export const packageMetadata: RegistryFamilyDetail = {
	id: 'new-math',
	family: 'New Math',
	provider: 'other',
	status: 'active',
	classifications: ['serif'],
	tags: [],
	sourceModified: '2026-01-01',
	axes: [],
	languages: [],
	license: {
		id: 'LicenseRef-Test',
		url: 'https://example.com/license',
		text: 'Test license',
	},
	provenance: { type: 'registry' },
	previewSource: source,
	distribution: {
		static: [{ weight: 400, style: 'normal', source }],
		characters: { type: 'all' },
	},
	sources: [fixtureSource('Math.ttf', source, 1)],
};
export const packageManifest: PackageOutputManifest = {
	schemaVersion: 1,
	family: 'New Math',
	sourceModified: '2026-01-01',
	faces: [
		{
			subset: 'full',
			weight: 400,
			style: 'normal',
			isVariable: false,
			sliceIndex: 0,
			unicodeRange: '',
			sources: [
				{ filename: 'new-math-full-400-normal.woff2', format: 'woff2' },
			],
		},
	],
	entrypoints: { 'index.css': [0], '400.css': [0] },
};

// The Worker stores these bytes; the website consumes the same manifest over HTTP.
export function newMathArtifact() {
	const artifact = 'a'.repeat(64);
	const base = '/v1/registry/families/new-math/artifacts/static';
	const bytes = new TextEncoder().encode('fixture');
	const manifest = PreparedArtifactSchema.parse({
		schemaVersion: 1,
		id: 'new-math',
		kind: 'static',
		artifact,
		profile: 'web-1',
		metadata: packageMetadata,
		manifest: packageManifest,
		files: ['index.css', '400.css', 'files/new-math-full-400-normal.woff2'].map(
			(path) => ({
				path,
				sha256: sha256(bytes),
				size: bytes.byteLength,
				url: `${base}/${artifact}/${path}`,
			}),
		),
	});
	return { bytes, manifest };
}

export const publishedFamilies = [
	['abel', 'Abel'],
	['recursive', 'Recursive'],
	['new-math', 'New Math'],
	['variable-only', 'Variable Only'],
].map(([id, family]) => ({
	id,
	family,
	provider: 'other',
	status: 'active',
	classifications: ['serif'],
	tags: [],
	sourceModified: '2026-01-01',
	axes: [],
}));
