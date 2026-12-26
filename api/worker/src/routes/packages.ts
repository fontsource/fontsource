import {
	PackageKindSchema,
	PackageVersionSchema,
	PublishedPackageOutputSchema,
	PublishedPackagesSchema,
} from '@fontsource-utils/registry/published-packages';
import { contentJson, OpenAPIRoute } from 'chanfana';
import type { Context } from 'hono';

import type { AppEnv } from '../env.ts';
import { getPackageOutput } from '../features/metadata/packages/output.ts';
import { getPublishedPackages } from '../features/metadata/store.ts';
import { ErrorResponseSchema, FamilyParamSchema } from '../schemas/common.ts';

export class ListPublishedPackagesRoute extends OpenAPIRoute {
	schema = {
		tags: ['Metadata'],
		operationId: 'listPublishedPackages',
		summary: 'List Published Packages',
		description:
			'Returns the current published versions of the static and variable packages for each font ID. A family only lists the packages available for it.',
		responses: {
			'200': {
				description: 'Promoted versions keyed by family ID',
				...contentJson(PublishedPackagesSchema),
			},
		},
	};
	async handle(c: Context<AppEnv>) {
		return c.json(await getPublishedPackages(c));
	}
}
export class GetPackageOutputRoute extends OpenAPIRoute {
	schema = {
		tags: ['Metadata'],
		operationId: 'getPackageOutput',
		summary: 'Get a Package Manifest',
		description:
			'Returns the metadata and manifest for an exact V6 package version. Each CSS filename in `manifest.entrypoints` maps to an ordered list of indices in `manifest.faces`. The `sources` of each face list the files included in the package.',
		request: {
			params: FamilyParamSchema.extend({
				kind: PackageKindSchema,
				version: PackageVersionSchema.meta({ examples: ['6.0.0'] }),
			}),
		},
		responses: {
			'200': {
				description: 'Built faces, entrypoints and frozen build metadata',
				...contentJson(PublishedPackageOutputSchema),
			},
			'404': {
				description: 'Package version unavailable',
				...contentJson(ErrorResponseSchema),
			},
			'502': {
				description: 'Published package output unavailable or invalid',
				...contentJson(ErrorResponseSchema),
			},
		},
	};
	async handle(c: Context<AppEnv>) {
		const {
			params: { id, kind, version },
		} = await this.getValidatedData<typeof this.schema>();
		return getPackageOutput(c, id, kind, version);
	}
}
