import {
	RegistryIdParamSchema,
	RegistrySourceParamSchema,
	RevisionSchema,
} from '@fontsource-utils/formats/registry';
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
} from '@fontsource-utils/formats/views';
import { OpenAPIRoute } from 'chanfana';
import type { Context } from 'hono';
import { z } from 'zod';

import { CACHE_POLICIES } from '../constants.ts';
import type { AppEnv } from '../env.ts';
import {
	getRegistrySource,
	getRegistrySourcePreview,
	getRegistryView,
	listRegistryFamilySources,
} from '../features/registry/handler.ts';
import { getCurrentSnapshot } from '../features/registry/snapshot.ts';
import {
	errorExample,
	FamilyParamSchema,
	jsonExample,
} from '../schemas/common.ts';
import { weightAxis } from '../schemas/metadata-examples.ts';
import {
	RegistryFamilySourcesSchema,
	RegistryQuerySchema,
} from '../schemas/registry.ts';
import {
	capabilities,
	family,
	familyDetail,
	sourceHash,
} from '../schemas/registry-examples.ts';

type AppContext = Context<AppEnv>;

const sourceParams = RegistrySourceParamSchema.extend({
	sha256: RegistrySourceParamSchema.shape.sha256.meta({
		examples: [sourceHash],
	}),
});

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
	schema = {
		tags: ['Registry'],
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
		responses: registryResponses(RegistryFamiliesSchema, [family]),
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
		responses: registryResponses(RegistryTaxonomySchema, {
			classifications: {
				display: { label: 'Display' },
				handwriting: { label: 'Handwriting' },
				monospace: { label: 'Monospace' },
				'sans-serif': { label: 'Sans Serif' },
				serif: { label: 'Serif' },
				'slab-serif': { label: 'Slab Serif' },
				symbols: { label: 'Symbols' },
			},
			tagGroups: { expressive: { label: 'Expressive' } },
			tags: { 'expressive/calm': { label: 'Calm' } },
		}),
	};

	async handle(c: AppContext) {
		return getRegistryView(c, 'taxonomy.json');
	}
}

const familyRequest = {
	query: RegistryQuerySchema,
	params: FamilyParamSchema.extend({
		id: FamilyParamSchema.shape.id.meta({ examples: ['abel'] }),
	}),
};

const familySources = RegistryFamilySourcesSchema.parse(familyDetail);
const familyNotFound = {
	description: 'Registry family not found or snapshot not found',
	...errorExample(404, 'Not Found. Registry family does not exist.'),
};

export class GetRegistryFamilyRoute extends OpenAPIRoute {
	schema = {
		tags: ['Registry'],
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

	async handle(c: AppContext) {
		const data = await this.getValidatedData<typeof this.schema>();
		return getRegistryView(
			c,
			`families/${data.params.id}.json`,
			'Not Found. Registry family does not exist.',
		);
	}
}

export class ListRegistryFamilySourcesRoute extends OpenAPIRoute {
	schema = {
		tags: ['Registry'],
		operationId: 'listRegistryFamilySources',
		summary: 'List Family Sources',
		description:
			'Returns the original font files and license for a family. Each source describes one static face or variable font, not a published package. Follow `downloadUrl` for the original bytes and `capabilitiesUrl` for Unicode coverage and OpenType features. Pass the same `revision` to read capabilities from this snapshot.',
		request: familyRequest,
		responses: {
			...registryResponses(RegistryFamilySourcesSchema, familySources),
			'404': familyNotFound,
		},
	};

	async handle(c: AppContext) {
		const { params, query } = await this.getValidatedData<typeof this.schema>();
		return listRegistryFamilySources(c, params.id, query.revision);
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
			...registryResponses(RegistryFamilySymbolsSchema, [
				{ name: 'home', codepoint: 0xe88a, categories: ['action'] },
			]),
			'404': {
				description:
					'Registry family symbol catalog not found or snapshot not found',
				...errorExample(
					404,
					'Not Found. Registry family does not have a symbol catalog.',
				),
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
		responses: registryResponses(RegistryLanguagesSchema, [
			{
				id: 'en_Latn',
				language: 'en',
				script: 'Latn',
				direction: 'ltr',
				name: 'English',
				autonym: 'English',
				sampleText: {
					short: 'All people are born free',
					long: 'All people are born free and equal',
				},
			},
		]),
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
		responses: registryResponses(RegistrySubsetsSchema, [
			'cyrillic',
			'greek',
			'latin',
			'latin-ext',
		]),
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
		responses: registryResponses(RegistryAxesSchema, weightAxis),
	};

	async handle(c: AppContext) {
		return getRegistryView(c, 'axes.json');
	}
}

const sourceFile = {
	tags: ['Registry'],
	request: { params: sourceParams },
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
		'400': {
			description: 'Invalid source digest',
			...errorExample(
				400,
				'Bad Request. params.sha256: Invalid string: must match pattern /^[0-9a-f]{64}$/.',
			),
		},
		'404': {
			description: 'Registry source not found',
			...errorExample(404, 'Not Found. Registry source does not exist.'),
		},
		'502': {
			description: 'The archived source metadata is invalid',
			...errorExample(502, 'Bad Gateway. Registry source metadata is invalid.'),
		},
	},
};

export class GetRegistrySourceRoute extends OpenAPIRoute {
	schema = {
		...sourceFile,
		operationId: 'getRegistrySource',
		summary: 'Get a Source Font',
		description:
			'Returns the original TTF or OTF file identified by its SHA-256 digest. For web use, look up the files in the published package manifest.',
	};

	async handle(c: AppContext) {
		const { params } = await this.getValidatedData<typeof this.schema>();
		return getRegistrySource(c, params.sha256);
	}
}

export class DownloadRegistrySourceRoute extends OpenAPIRoute {
	schema = {
		...sourceFile,
		operationId: 'downloadRegistrySource',
		summary: 'Download a Source Font',
		description:
			'Returns the original TTF or OTF as an attachment named after its SHA-256 digest. For the original filename and license, list the family’s sources.',
	};

	async handle(c: AppContext) {
		const { params } = await this.getValidatedData<typeof this.schema>();
		return getRegistrySource(c, params.sha256, true);
	}
}

export class GetRegistrySourcePreviewRoute extends OpenAPIRoute {
	schema = {
		tags: ['Registry'],
		operationId: 'getRegistrySourcePreview',
		'x-fontsource-visibility': 'unlisted',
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
				...errorExample(
					404,
					'Not Found. Registry source preview does not exist.',
				),
			},
			'502': {
				description: 'The archived source preview metadata is invalid',
				...errorExample(
					502,
					'Bad Gateway. Registry source preview metadata is invalid.',
				),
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
			...registryResponses(RegistrySourceCapabilitiesSchema, capabilities),
			'404': {
				description:
					'Registry source capabilities not found or snapshot not found',
				...errorExample(
					404,
					'Not Found. Registry source capabilities do not exist.',
				),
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
