import {
	PackageKindSchema,
	PublishedPackageOutputSchema,
	PublishedPackagesSchema,
} from '@fontsource-utils/formats/published-packages';
import { OpenAPIRoute } from 'chanfana';
import type { Context } from 'hono';

import type { AppEnv } from '../env.ts';
import { getPackageOutput } from '../features/metadata/packages/output.ts';
import { getPublishedPackages } from '../features/metadata/store.ts';
import {
	ExactVersionSchema,
	errorExample,
	FamilyParamSchema,
	jsonExample,
} from '../schemas/common.ts';
import { manifest } from '../schemas/package-examples.ts';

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
				...jsonExample(PublishedPackagesSchema, {
					abel: { static: '6.0.0' },
					recursive: { static: '6.0.0', variable: '6.0.0' },
				}),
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
			'Returns the metadata and manifest for an exact package version. Each CSS filename in `manifest.entrypoints` maps to an ordered list of indices in `manifest.faces`. The `sources` of each face list the files included in the package.',
		request: {
			params: FamilyParamSchema.extend({
				kind: PackageKindSchema.meta({ examples: ['static'] }),
				id: FamilyParamSchema.shape.id.meta({ examples: ['abel'] }),
				version: ExactVersionSchema,
			}),
		},
		responses: {
			'200': {
				description: 'Built faces, entrypoints and frozen build metadata',
				...jsonExample(PublishedPackageOutputSchema, {
					id: 'abel',
					kind: 'static',
					version: '6.0.0',
					manifest,
					metadata: {
						schemaVersion: 1,
						id: 'abel',
						family: 'Abel',
						provider: 'google',
						category: 'sans-serif',
						variable: false,
						weights: [400],
						styles: ['normal'],
						subsets: ['latin'],
						defaultSubset: 'latin',
					},
				}),
			},
			'400': {
				description: 'Invalid family ID, package kind or exact version',
				...errorExample(
					400,
					'Bad Request. params.version: Expected an exact package version.',
				),
			},
			'404': {
				description: 'Package version unavailable',
				...errorExample(404, 'Unable to resolve version "6.9.9"'),
			},
			'502': {
				description: 'Published package output unavailable or invalid',
				...errorExample(
					502,
					'Bad Gateway. Package output manifest is unavailable.',
				),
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
