import { getPackageOutput } from '@fontsource-utils/api';

import {
	matchesOutput,
	PackageMetadataSchema,
} from '../../api/shared/package-metadata.ts';
import {
	PublishedPackageOutputSchema,
	type PublishedPackages,
} from '../../api/shared/published-packages.ts';

// Both search and promotion need the exact package, never the current catalog record.
export async function readPublishedOutput(
	id: string,
	kind: keyof PublishedPackages[string],
	version: string,
) {
	const data = await getPackageOutput(
		{ id, kind, version },
		{
			signal: AbortSignal.timeout(30_000),
			fetch: async (input) => {
				const response = await fetch(input);
				if (!response.ok) {
					throw new Error(
						`Package output ${id}/${kind}@${version}: ${response.status}`,
					);
				}
				return response;
			},
		},
	);
	// Release confirmation and search require a sealed summary, not a registry view.
	const output = PublishedPackageOutputSchema.extend({
		metadata: PackageMetadataSchema,
	}).parse(data);
	if (
		output.id !== id ||
		output.kind !== kind ||
		output.version !== version ||
		output.metadata.id !== id ||
		!matchesOutput(output.metadata, output.manifest, kind === 'variable')
	) {
		throw new Error(`Unverified package output ${id}/${kind}@${version}`);
	}
	return output;
}
