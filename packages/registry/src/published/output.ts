import { ApiError, getPackageOutput } from '@fontsource-utils/api';
import { matchesOutput } from '@fontsource-utils/formats/package-metadata';
import {
	PublishedPackageOutputSchema,
	type PublishedPackages,
} from '@fontsource-utils/formats/published-packages';
import {
	fetchRegistryInput,
	registryFailure,
} from '@fontsource-utils/registry-client';
import { logger } from '@fontsource-utils/telemetry/logger';

// Both search and promotion need the exact package, never the current catalog record.
export async function readPublishedOutput(
	id: string,
	kind: keyof PublishedPackages[string],
	version: string,
) {
	try {
		const data = await getPackageOutput(
			{ id, kind, version },
			{ fetch: (input) => fetchRegistryInput(new Request(input)) },
		);
		return verifyPublishedOutput(id, kind, version, data);
	} catch (error) {
		logger.error(error, {
			operation: 'registry.publishedOutput',
			fontId: id,
			kind,
			version,
			status: error instanceof ApiError ? error.status : undefined,
			reason:
				registryFailure(error) ??
				(error instanceof ApiError ? 'rejected' : 'validation'),
		});
		throw error;
	}
}

export function verifyPublishedOutput(
	id: string,
	kind: keyof PublishedPackages[string],
	version: string,
	data: unknown,
) {
	// Release confirmation and search require a sealed summary, not a registry view.
	const output = PublishedPackageOutputSchema.parse(data);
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
