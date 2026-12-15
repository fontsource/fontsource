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
	const response = await fetch(
		`https://api.fontsource.org/v1/packages/${id}/${kind}/${version}`,
		{ signal: AbortSignal.timeout(30_000) },
	);
	if (!response.ok) {
		throw new Error(
			`Package output ${id}/${kind}@${version}: ${response.status}`,
		);
	}
	// Release confirmation and search require a sealed summary, not a registry view.
	const output = PublishedPackageOutputSchema.extend({
		metadata: PackageMetadataSchema,
	}).parse(await response.json());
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
