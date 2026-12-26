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
import { ErrorResponseSchema, FamilyParamSchema } from '../schemas/common.ts';
import { RegistryQuerySchema } from '../schemas/registry.ts';

type AppContext = Context<AppEnv>;

const sourceParams = RegistrySourceParamSchema.extend({
	// Cardo Regular from the checked-in registry.
	sha256: RegistrySourceParamSchema.shape.sha256.meta({
		examples: [
			'bcb81f376f1c3892c7026dabf2beafbd1a7ee8ae95d132ee7d4ff7d7c3988261',
		],
	}),
});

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
		summary: 'Get the Registry Revision',
		description:
			'Returns the current registry revision. Pass it as the `revision` query parameter on subsequent requests to read related data from the same snapshot.',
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
		summary: 'List Font Families',
		description:
			'Returns an array of font family summaries. Use the family ID to retrieve its sources and distribution settings. Some families do not yet have a published npm package.',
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
		summary: 'Get Classifications and Tags',
		description:
			'Returns the classifications and tags used by the font families in the selected registry revision.',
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
		summary: 'Get a Font Family',
		description:
			'Returns the family’s license, provenance, source files and distribution settings. For the files included in an npm release, use the package manifest.',
		request: {
			query: RegistryQuerySchema,
			params: FamilyParamSchema,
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
		summary: 'Get Family Symbols',
		description:
			'Returns the symbols in a font family. If the family has no symbol catalog, the request returns `404`.',
		request: {
			query: RegistryQuerySchema,
			params: RegistryIdParamSchema.extend({
				id: RegistryIdParamSchema.shape.id.meta({
					examples: ['material-icons'],
				}),
			}),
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
		summary: 'List Languages',
		description:
			'Returns the languages supported by families in the registry. A language can span multiple Unicode subsets.',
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
		summary: 'List Unicode Subsets',
		description:
			'Returns the Unicode subsets defined in the registry. For the subsets included in a font package, see its manifest.',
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
		summary: 'List Variable Axes',
		description:
			'Returns the axis definitions for a registry revision. To find the ranges supported by a particular family, request its variable font axes.',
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
		summary: 'Get a Source Font',
		description:
			'Returns the original TTF or OTF file identified by its SHA-256 digest. Use the WOFF2 preview to display the font in a browser.',
		request: {
			params: sourceParams,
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
		summary: 'Get a Source Font Preview',
		description:
			'Returns a WOFF2 preview of the full source font. Use the versioned filename in the source’s `previewUrl`.',
		request: {
			params: sourceParams.extend({
				file: z
					.string()
					.regex(/^[1-9][0-9]*\.woff2$/)
					.describe('Versioned WOFF2 filename')
					.meta({ examples: ['1.woff2'] }),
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
		summary: 'Get Source Font Capabilities',
		description:
			'Returns the Unicode coverage, OpenType features and outline format of a single source file.',
		request: {
			query: RegistryQuerySchema,
			params: sourceParams,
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
