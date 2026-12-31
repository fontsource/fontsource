import { packageView } from '@fontsource-utils/formats/content';
import { describePackage } from '@fontsource-utils/formats/package-metadata';
import { temporaryDirectory } from '@fontsource-utils/testing/files';
import { http, server } from '@fontsource-utils/testing/http';
import { expect, it } from 'vitest';

import {
	mockPreparedRegistry,
	recursiveFixture,
	serveLocalArtifacts,
	setupRegistryR2,
} from '../fixtures/testing.ts';
import { readPinnedPackage } from './pinned.ts';

setupRegistryR2();
it('rejects malformed npm pins and published data from another build', async () => {
	const root = await temporaryDirectory('published');
	const [output] = await mockPreparedRegistry(root, recursiveFixture());
	const { id, kind, manifest, artifact } = output;
	const metadata = describePackage(output.metadata, manifest);
	const version = '6.0.0';
	let pin = packageView(metadata, manifest, artifact).hash;
	serveLocalArtifacts(root);
	server.use(
		http.get(
			`https://registry.npmjs.org/@fontsource/recursive/${version}`,
			() =>
				Response.json({
					name: '@fontsource/recursive',
					version,
					fontsource: pin,
				}),
		),
	);
	const expected = {
		id,
		kind,
		version,
		manifest,
		metadata: { ...metadata, attribution: 'Another build' },
	};
	await expect(readPinnedPackage(expected)).rejects.toThrow(
		'Package pin mismatch',
	);
	pin = 'invalid';
	await expect(readPinnedPackage({ id, kind, version })).rejects.toThrow(
		/fontsource/,
	);
});
