import {
	RegistryIdParamSchema,
	RevisionSchema,
} from '@fontsource-utils/formats/registry';
import {
	RegistryFamiliesSchema,
	RegistryFamilyDetailSchema,
	RegistrySubsetSchema,
} from '@fontsource-utils/formats/views';
import { OpenAPIRoute } from 'chanfana';
import type { Context } from 'hono';
import { z } from 'zod';

import { CACHE_POLICIES } from '../constants.ts';
import type { AppEnv } from '../env.ts';
import { getRegistryView } from '../features/registry/handler.ts';
import { getCurrentSnapshot } from '../features/registry/snapshot.ts';
import {
	errorExample,
	FamilyParamSchema,
	jsonExample,
} from '../schemas/common.ts';
import { RegistryQuerySchema } from '../schemas/registry.ts';
import { family, familyDetail } from '../schemas/registry-examples.ts';

type AppContext = Context<AppEnv>;

const registryResponses = <T>(schema: z.ZodType<T>, example: NoInfer<T>) => ({
	'200': {
		description: 'Registry data from the selected snapshot',
		headers: z.object({
			ETag: z
				.string()
				.describe('Pass this value in If-None-Match to check for updates.'),
			'X-Registry-Revision': RevisionSchema.describe(
				'Resolved registry snapshot revision',
			),
		}),
		...jsonExample(schema, example),
	},
	'304': {
		description: 'Not modified (conditional request)',
	},
	'400': {
		description: 'Invalid registry revision',
		...errorExample(400, 'Bad Request. Invalid registry revision.'),
	},
	'404': {
		description: 'Registry snapshot not found',
		...errorExample(404, 'Not Found. Registry snapshot does not exist.'),
	},
	'502': {
		description: 'The selected registry snapshot is unavailable or incomplete',
		...errorExample(502, 'Bad Gateway. Registry snapshot is incomplete.'),
	},
});

export class GetRegistryRevisionRoute extends OpenAPIRoute {
	override schema = {
		tags: ['Registry'],
		'x-fontsource-visibility': 'unlisted',
		operationId: 'getRegistryRevision',
		summary: 'Get the Registry Revision',
		description:
			'Returns the current registry revision. Pass it as the `revision` query parameter on subsequent requests to read related data from the same snapshot.',
		responses: {
			'200': {
				description: 'Current revision for pinned registry requests',
				...jsonExample(z.object({ revision: RevisionSchema }), {
					revision: 'c42536aaf1067705b1b37fa2c9af2c5992ae1e1c',
				}),
			},
			'502': {
				description: 'Registry pointer is unavailable or invalid',
				...errorExample(502, 'Bad Gateway. Registry snapshot is unavailable.'),
			},
		},
	};

	override async handle(c: AppContext) {
		return c.json(
			{ revision: (await getCurrentSnapshot(c.env.REGISTRY)).revision },
			200,
			CACHE_POLICIES.noStore,
		);
	}
}

export class ListRegistryFamiliesRoute extends OpenAPIRoute {
	override schema = {
		tags: ['Registry'],
		'x-fontsource-visibility': 'unlisted',
		operationId: 'listRegistryFamilies',
		summary: 'List Font Families',
		description:
			'Returns an array of font family summaries. Use the family ID to retrieve its sources and distribution settings. Some families do not yet have a published npm package.',
		request: { query: RegistryQuerySchema },
		responses: registryResponses(RegistryFamiliesSchema, [family]),
	};

	override async handle(c: AppContext) {
		return getRegistryView(c, 'families.json');
	}
}

const familyRequest = {
	query: RegistryQuerySchema,
	params: FamilyParamSchema.extend({
		id: FamilyParamSchema.shape.id.meta({ examples: ['abel'] }),
	}),
};

const familyNotFound = {
	description: 'Registry family not found or snapshot not found',
	...errorExample(404, 'Not Found. Registry family does not exist.'),
};

export class GetRegistryFamilyRoute extends OpenAPIRoute {
	override schema = {
		tags: ['Registry'],
		'x-fontsource-visibility': 'unlisted',
		operationId: 'getRegistryFamily',
		summary: 'Get a Font Family',
		description:
			'Returns the family’s license, provenance, source files and distribution settings. For the files included in an npm release, use the package manifest.',
		request: familyRequest,
		responses: {
			...registryResponses(RegistryFamilyDetailSchema, familyDetail),
			'404': familyNotFound,
		},
	};

	override async handle(c: AppContext) {
		const data = await this.getValidatedData<typeof this.schema>();
		return getRegistryView(
			c,
			`families/${data.params.id}.json`,
			'Not Found. Registry family does not exist.',
			data.query,
		);
	}
}

export class GetRegistrySubsetRoute extends OpenAPIRoute {
	override schema = {
		tags: ['Registry'],
		'x-fontsource-visibility': 'unlisted',
		operationId: 'getRegistrySubset',
		summary: 'Get a Unicode Subset',
		description:
			'Returns the Unicode range and slices for a subset in the selected registry revision.',
		request: {
			query: RegistryQuerySchema,
			params: RegistryIdParamSchema.extend({
				id: RegistryIdParamSchema.shape.id.meta({ examples: ['latin'] }),
			}),
		},
		responses: {
			...registryResponses(RegistrySubsetSchema, {
				id: 'latin',
				unicodeRange: 'U+0000-00FF',
			}),
			'404': {
				description: 'Registry subset not found or snapshot not found',
				...errorExample(404, 'Not Found. Registry subset does not exist.'),
			},
		},
	};

	override async handle(c: AppContext) {
		const data = await this.getValidatedData<typeof this.schema>();
		return getRegistryView(
			c,
			`subsets/${data.params.id}.json`,
			'Not Found. Registry subset does not exist.',
			data.query,
		);
	}
}
