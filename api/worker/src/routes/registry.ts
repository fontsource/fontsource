import {
	RegistryIdParamSchema,
	RegistrySourceParamSchema,
} from '@fontsource-utils/registry/snapshot';
import {
	RegistryAxesSchema,
	RegistryFamiliesSchema,
	RegistryFamilyDetailSchema,
	RegistryFamilySymbolsSchema,
	RegistryLanguagesSchema,
	RegistrySourceCapabilitiesSchema,
	RegistrySubsetSchema,
	RegistrySubsetsSchema,
	RegistryTaxonomySchema,
} from '@fontsource-utils/registry/views';
import { contentJson, OpenAPIRoute } from 'chanfana';
import type { Context } from 'hono';
import { z } from 'zod';

import { CACHE_POLICIES } from '../constants.ts';
import type { AppEnv } from '../env.ts';
import {
	getRegistrySource,
	getRegistrySourcePreview,
	getRegistryView,
} from '../features/registry/handler.ts';
import { getCurrentSnapshot } from '../features/registry/snapshot.ts';
import { ErrorResponseSchema } from '../schemas/common.ts';
import { RegistryQuerySchema } from '../schemas/registry.ts';

type AppContext = Context<AppEnv>;

const registryResponses = (schema: z.ZodType) => ({
	'200': {
		description: 'Registry data from the selected snapshot',
		headers: z.object({
			'X-Registry-Revision': z
				.string()
				.describe('Resolved registry snapshot revision'),
		}),
		...contentJson(schema),
	},
	'304': {
		description: 'Not modified (conditional request)',
	},
	'400': {
		description: 'Invalid registry revision',
		...contentJson(ErrorResponseSchema),
	},
	'404': {
		description: 'Registry snapshot not found',
		...contentJson(ErrorResponseSchema),
	},
	'502': {
		description: 'The selected registry snapshot is unavailable or incomplete',
		...contentJson(ErrorResponseSchema),
	},
});

export class GetRegistryRevisionRoute extends OpenAPIRoute {
	schema = {
		tags: ['Registry'],
		operationId: 'getRegistryRevision',
		summary: 'Read the current completed registry revision',
		responses: {
			'200': {
				description: 'Current revision for pinned registry requests',
				...contentJson(
					z.object({ revision: z.string().regex(/^[0-9a-f]{40}$/) }),
				),
			},
			'502': {
				description: 'Registry pointer is unavailable or invalid',
				...contentJson(ErrorResponseSchema),
			},
		},
	};

	async handle(c: AppContext) {
		return c.json(
			{ revision: (await getCurrentSnapshot(c.env.REGISTRY)).revision },
			200,
			CACHE_POLICIES.noStore,
		);
	}
}

export class ListRegistryFamiliesRoute extends OpenAPIRoute {
	schema = {
		tags: ['Registry'],
		operationId: 'listRegistryFamilies',
		summary: 'List registry font families',
		request: { query: RegistryQuerySchema },
		responses: registryResponses(RegistryFamiliesSchema),
	};

	async handle(c: AppContext) {
		return getRegistryView(c, 'families.json');
	}
}

export class GetRegistryTaxonomyRoute extends OpenAPIRoute {
	schema = {
		tags: ['Registry'],
		operationId: 'getRegistryTaxonomy',
		summary: 'Get registry classifications and tags',
		request: { query: RegistryQuerySchema },
		responses: registryResponses(RegistryTaxonomySchema),
	};

	async handle(c: AppContext) {
		return getRegistryView(c, 'taxonomy.json');
	}
}

export class GetRegistryFamilyRoute extends OpenAPIRoute {
	schema = {
		tags: ['Registry'],
		operationId: 'getRegistryFamily',
		summary: 'Get a registry font family',
		request: {
			query: RegistryQuerySchema,
			params: RegistryIdParamSchema,
		},
		responses: {
			...registryResponses(RegistryFamilyDetailSchema),
			'404': {
				description: 'Registry family not found or snapshot not found',
				...contentJson(ErrorResponseSchema),
			},
		},
	};

	async handle(c: AppContext) {
		const data = await this.getValidatedData<typeof this.schema>();
		return getRegistryView(
			c,
			`families/${data.params.id}.json`,
			'Not Found. Registry family does not exist.',
		);
	}
}

export class GetRegistryFamilySymbolsRoute extends OpenAPIRoute {
	schema = {
		tags: ['Registry'],
		operationId: 'getRegistryFamilySymbols',
		summary: 'Get a registry family symbol catalog',
		request: {
			query: RegistryQuerySchema,
			params: RegistryIdParamSchema,
		},
		responses: {
			...registryResponses(RegistryFamilySymbolsSchema),
			'404': {
				description:
					'Registry family symbol catalog not found or snapshot not found',
				...contentJson(ErrorResponseSchema),
			},
		},
	};

	async handle(c: AppContext) {
		const data = await this.getValidatedData<typeof this.schema>();
		return getRegistryView(
			c,
			`families/${data.params.id}/symbols.json`,
			'Not Found. Registry family does not have a symbol catalog.',
		);
	}
}

export class ListRegistryLanguagesRoute extends OpenAPIRoute {
	schema = {
		tags: ['Registry'],
		operationId: 'listRegistryLanguages',
		summary: 'List registry languages',
		request: { query: RegistryQuerySchema },
		responses: registryResponses(RegistryLanguagesSchema),
	};

	async handle(c: AppContext) {
		return getRegistryView(c, 'languages.json');
	}
}

export class ListRegistrySubsetsRoute extends OpenAPIRoute {
	schema = {
		tags: ['Registry'],
		operationId: 'listRegistrySubsets',
		summary: 'List registry Unicode subsets',
		request: { query: RegistryQuerySchema },
		responses: registryResponses(RegistrySubsetsSchema),
	};

	async handle(c: AppContext) {
		return getRegistryView(c, 'subsets.json');
	}
}

export class GetRegistrySubsetRoute extends OpenAPIRoute {
	schema = {
		tags: ['Registry'],
		operationId: 'getRegistrySubset',
		summary: 'Get a registry Unicode subset',
		request: {
			query: RegistryQuerySchema,
			params: RegistryIdParamSchema,
		},
		responses: {
			...registryResponses(RegistrySubsetSchema),
			'404': {
				description: 'Registry subset not found or snapshot not found',
				...contentJson(ErrorResponseSchema),
			},
		},
	};

	async handle(c: AppContext) {
		const data = await this.getValidatedData<typeof this.schema>();
		return getRegistryView(
			c,
			`subsets/${data.params.id}.json`,
			'Not Found. Registry subset does not exist.',
		);
	}
}

export class ListRegistryAxesRoute extends OpenAPIRoute {
	schema = {
		tags: ['Registry'],
		operationId: 'listRegistryAxes',
		summary: 'List registry variable axes',
		request: { query: RegistryQuerySchema },
		responses: registryResponses(RegistryAxesSchema),
	};

	async handle(c: AppContext) {
		return getRegistryView(c, 'axes.json');
	}
}

export class GetRegistrySourceRoute extends OpenAPIRoute {
	schema = {
		tags: ['Registry'],
		operationId: 'getRegistrySource',
		summary: 'Get an archived source font',
		request: {
			params: RegistrySourceParamSchema,
		},
		responses: {
			'200': {
				description: 'Original TTF or OTF source font',
				content: {
					'font/ttf': { schema: z.string().meta({ format: 'binary' }) },
					'font/otf': { schema: z.string().meta({ format: 'binary' }) },
				},
			},
			'304': {
				description: 'Not modified (conditional request)',
			},
			'404': {
				description: 'Registry source not found',
				...contentJson(ErrorResponseSchema),
			},
			'502': {
				description: 'The archived source metadata is invalid',
				...contentJson(ErrorResponseSchema),
			},
		},
	};

	async handle(c: AppContext) {
		const data = await this.getValidatedData<typeof this.schema>();
		return getRegistrySource(c, data.params.sha256);
	}
}

export class GetRegistrySourcePreviewRoute extends OpenAPIRoute {
	schema = {
		tags: ['Registry'],
		operationId: 'getRegistrySourcePreview',
		summary: 'Get a full-coverage WOFF2 source font preview',
		request: {
			params: RegistrySourceParamSchema.extend({
				file: z
					.string()
					.regex(/^[1-9][0-9]*\.woff2$/)
					.describe('Versioned WOFF2 filename'),
			}),
		},
		responses: {
			'200': {
				description:
					'WOFF2 source font preserving all glyphs, features, and axes',
				content: {
					'font/woff2': { schema: z.string().meta({ format: 'binary' }) },
				},
			},
			'304': {
				description: 'Not modified (conditional request)',
			},
			'404': {
				description: 'Registry source preview not found',
				...contentJson(ErrorResponseSchema),
			},
			'502': {
				description: 'The archived source preview metadata is invalid',
				...contentJson(ErrorResponseSchema),
			},
		},
	};

	async handle(c: AppContext) {
		const data = await this.getValidatedData<typeof this.schema>();
		return getRegistrySourcePreview(c, data.params.sha256, data.params.file);
	}
}

export class GetRegistrySourceCapabilitiesRoute extends OpenAPIRoute {
	schema = {
		tags: ['Registry'],
		operationId: 'getRegistrySourceCapabilities',
		summary: 'Get archived source font capabilities',
		request: {
			query: RegistryQuerySchema,
			params: RegistrySourceParamSchema,
		},
		responses: {
			...registryResponses(RegistrySourceCapabilitiesSchema),
			'404': {
				description:
					'Registry source capabilities not found or snapshot not found',
				...contentJson(ErrorResponseSchema),
			},
		},
	};

	async handle(c: AppContext) {
		const data = await this.getValidatedData<typeof this.schema>();
		return getRegistryView(
			c,
			`sources/${data.params.sha256}/capabilities.json`,
			'Not Found. Registry source capabilities do not exist.',
		);
	}
}
