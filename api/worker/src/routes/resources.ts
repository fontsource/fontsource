import {
	RegistryIdParamSchema,
	RegistrySourceParamSchema,
} from '@fontsource-utils/formats/registry';
import {
	PublicFamilySchema,
	publicFamily,
	RegistryAxesSchema,
	RegistryFamiliesSchema,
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

import type { AppEnv } from '../env.ts';
import {
	getPublicFamily,
	getPublicView,
	getSource,
	getSourcePreview,
} from '../features/registry/handler.ts';
import {
	errorExample,
	FamilyParamSchema,
	jsonExample,
} from '../schemas/common.ts';
import { weightAxis } from '../schemas/metadata-examples.ts';
import {
	capabilities,
	family,
	familyDetail,
	sourceHash,
} from '../schemas/registry-examples.ts';

type AppContext = Context<AppEnv>;

const publicResponses = <T>(schema: z.ZodType<T>, example: NoInfer<T>) => ({
	'200': {
		description: 'Current metadata',
		headers: z.object({
			ETag: z
				.string()
				.describe('Pass this value in If-None-Match to check for updates.'),
		}),
		...jsonExample(schema, example),
	},
	'304': { description: 'Not modified (conditional request)' },
	'502': {
		description: 'Metadata unavailable',
		...errorExample(502, 'Bad Gateway. Metadata unavailable.'),
	},
});

export class ListFamiliesRoute extends OpenAPIRoute {
	override schema = {
		tags: ['Families'],
		operationId: 'listFamilies',
		summary: 'List Font Families',
		description:
			'Lists upstream families, including those without a published package. For published fonts, use /v1/fonts.',
		responses: publicResponses(RegistryFamiliesSchema, [family]),
	};
	override async handle(c: AppContext) {
		return getPublicView(c, 'families.json');
	}
}

export class GetFamilyRoute extends OpenAPIRoute {
	override schema = {
		tags: ['Families'],
		operationId: 'getFamily',
		summary: 'Get a Font Family',
		description:
			'Returns licensing, provenance, distribution and original files. Use each source’s sha256 at `/v1/sources/{sha256}`. If symbols is present, request `/v1/families/{id}/symbols`.',
		request: {
			params: FamilyParamSchema.extend({
				id: FamilyParamSchema.shape.id.meta({ examples: ['abel'] }),
			}),
		},
		responses: {
			...publicResponses(PublicFamilySchema, publicFamily(familyDetail)),
			'404': {
				description: 'Family not found',
				...errorExample(404, 'Not Found. Family not found.'),
			},
		},
	};
	override async handle(c: AppContext) {
		const { params } = await this.getValidatedData<typeof this.schema>();
		return getPublicFamily(c, params.id);
	}
}

export class GetFamilySymbolsRoute extends OpenAPIRoute {
	override schema = {
		tags: ['Families'],
		operationId: 'getFamilySymbols',
		summary: 'Get Family Symbols',
		description:
			'Returns the symbols in a font family. If the family has no symbol catalog, the request returns `404`.',
		request: {
			params: RegistryIdParamSchema.extend({
				id: RegistryIdParamSchema.shape.id.meta({
					examples: ['material-icons'],
				}),
			}),
		},
		responses: {
			...publicResponses(RegistryFamilySymbolsSchema, [
				{ name: 'home', codepoint: 0xe88a, categories: ['action'] },
			]),
			'404': {
				description: 'Family symbol catalog not found',
				...errorExample(
					404,
					'Not Found. Family does not have a symbol catalog.',
				),
			},
		},
	};

	override async handle(c: AppContext) {
		const data = await this.getValidatedData<typeof this.schema>();
		return getPublicView(
			c,
			`families/${data.params.id}/symbols.json`,
			'Not Found. Family does not have a symbol catalog.',
		);
	}
}

export class GetTaxonomyRoute extends OpenAPIRoute {
	override schema = {
		tags: ['Reference'],
		operationId: 'getTaxonomy',
		summary: 'Get Classifications and Tags',
		description:
			'Returns the classifications and tags used by the font families.',

		responses: publicResponses(RegistryTaxonomySchema, {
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

	override async handle(c: AppContext) {
		return getPublicView(c, 'taxonomy.json');
	}
}

export class ListLanguagesRoute extends OpenAPIRoute {
	override schema = {
		tags: ['Reference'],
		operationId: 'listLanguages',
		summary: 'List Languages',
		description:
			'Returns the languages supported by families. A language can span multiple Unicode subsets.',

		responses: publicResponses(RegistryLanguagesSchema, [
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

	override async handle(c: AppContext) {
		return getPublicView(c, 'languages.json');
	}
}

export class ListSubsetsRoute extends OpenAPIRoute {
	override schema = {
		tags: ['Reference'],
		operationId: 'listSubsets',
		summary: 'List Unicode Subsets',
		description:
			'Returns the Unicode subsets defined. For the subsets included in a font package, see its manifest.',

		responses: publicResponses(RegistrySubsetsSchema, [
			'cyrillic',
			'greek',
			'latin',
			'latin-ext',
		]),
	};

	override async handle(c: AppContext) {
		return getPublicView(c, 'subsets.json');
	}
}

export class GetSubsetRoute extends OpenAPIRoute {
	override schema = {
		tags: ['Reference'],
		operationId: 'getSubset',
		summary: 'Get a Unicode Subset',
		description: 'Returns the Unicode range and slices for a subset.',
		request: {
			params: RegistryIdParamSchema.extend({
				id: RegistryIdParamSchema.shape.id.meta({ examples: ['latin'] }),
			}),
		},
		responses: {
			...publicResponses(RegistrySubsetSchema, {
				id: 'latin',
				unicodeRange: 'U+0000-00FF',
			}),
			'404': {
				description: 'Subset not found',
				...errorExample(404, 'Not Found. Subset not found.'),
			},
		},
	};
	override async handle(c: AppContext) {
		const { params } = await this.getValidatedData<typeof this.schema>();
		return getPublicView(
			c,
			`subsets/${params.id}.json`,
			'Not Found. Subset not found.',
		);
	}
}

export class ListAxesRoute extends OpenAPIRoute {
	override schema = {
		tags: ['Reference'],
		operationId: 'listAxes',
		summary: 'List Variable Axes',
		description:
			'Returns the axis definitions. To find the ranges supported by a particular family, request its variable font axes.',

		responses: publicResponses(RegistryAxesSchema, weightAxis),
	};

	override async handle(c: AppContext) {
		return getPublicView(c, 'axes.json');
	}
}

const sourceParams = RegistrySourceParamSchema.extend({
	sha256: RegistrySourceParamSchema.shape.sha256.meta({
		examples: [sourceHash],
	}),
});

const sourceFile = {
	tags: ['Sources'],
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
			description: 'Source not found',
			...errorExample(404, 'Not Found. Source does not exist.'),
		},
		'502': {
			description: 'The archived source metadata is invalid',
			...errorExample(502, 'Bad Gateway. Source metadata is invalid.'),
		},
	},
};

export class GetSourceRoute extends OpenAPIRoute {
	override schema = {
		...sourceFile,
		operationId: 'getSource',
		summary: 'Get a Source Font',
		description:
			'Returns the original TTF or OTF file identified by its SHA-256 digest. For web use, look up the files in the published package manifest.',
	};

	override async handle(c: AppContext) {
		const { params } = await this.getValidatedData<typeof this.schema>();
		return getSource(c, params.sha256);
	}
}

export class DownloadSourceRoute extends OpenAPIRoute {
	override schema = {
		...sourceFile,
		operationId: 'downloadSource',
		responses: {
			...sourceFile.responses,
			'200': {
				...sourceFile.responses['200'],
				headers: z.object({
					'Content-Disposition': z
						.string()
						.describe(
							'Attachment named after the digest with the original format extension.',
						),
				}),
			},
		},
		summary: 'Download a Source Font',
		description:
			'Returns the original TTF or OTF as an attachment named after its SHA-256 digest. For the original filename and license, read the family record.',
	};

	override async handle(c: AppContext) {
		const { params } = await this.getValidatedData<typeof this.schema>();
		return getSource(c, params.sha256, true);
	}
}

export class GetSourcePreviewRoute extends OpenAPIRoute {
	override schema = {
		tags: ['Sources'],
		operationId: 'getSourcePreview',

		summary: 'Get a Source Font Preview',
		description:
			'Returns a WOFF2 preview of the full source font. Follow the source’s `previewUrl` when present. Otherwise use the original source.',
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
				description: 'Source preview not found',
				...errorExample(404, 'Not Found. Source preview does not exist.'),
			},
			'502': {
				description: 'The archived source preview metadata is invalid',
				...errorExample(
					502,
					'Bad Gateway. Source preview metadata is invalid.',
				),
			},
		},
	};

	override async handle(c: AppContext) {
		const data = await this.getValidatedData<typeof this.schema>();
		return getSourcePreview(c, data.params.sha256, data.params.file);
	}
}

export class GetSourceCapabilitiesRoute extends OpenAPIRoute {
	override schema = {
		tags: ['Sources'],
		operationId: 'getSourceCapabilities',
		summary: 'Get Source Font Capabilities',
		description:
			'Returns the Unicode coverage, OpenType features and outline format of a single source file.',
		request: {
			params: sourceParams,
		},
		responses: {
			...publicResponses(RegistrySourceCapabilitiesSchema, capabilities),
			'404': {
				description: 'Source capabilities not found',
				...errorExample(404, 'Not Found. Source capabilities do not exist.'),
			},
		},
	};

	override async handle(c: AppContext) {
		const data = await this.getValidatedData<typeof this.schema>();
		return getPublicView(
			c,
			`sources/${data.params.sha256}/capabilities.json`,
			'Not Found. Source capabilities do not exist.',
		);
	}
}
