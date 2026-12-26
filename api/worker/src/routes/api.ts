import { contentJson, OpenAPIRoute } from 'chanfana';
import type { Context } from 'hono';
import { z } from 'zod';

import type { AppEnv } from '../env.ts';
import { listAxisRegistry } from '../features/metadata/axis-registry/handler.ts';
import {
	getFont,
	listFonts,
	listFontValues,
} from '../features/metadata/catalog/handler.ts';
import { resolveFontPackages } from '../features/metadata/packages/resolve.ts';
import {
	getFontStats,
	getStatsBadge,
	listStats,
} from '../features/metadata/stats/handler.ts';
import {
	getVariableFont,
	listVariableFonts,
} from '../features/metadata/variable/handler.ts';
import { getFontVersions } from '../features/metadata/versions/handler.ts';
import {
	ErrorResponseSchema,
	FamilyParamSchema,
	IdParamSchema,
} from '../schemas/common.ts';
import {
	AxisRegistryCatalogSchema,
	AxisRegistryQuerySchema,
	FontDetailSchema,
	FontFilterQuerySchema,
	FontListItemSchema,
	FontlistQuerySchema,
	FontlistResponseSchema,
	FontPackageRequestSchema,
	FontPackageResponseSchema,
	StatsBadgeMetricSchema,
	StatsBadgeSchema,
	StatsMapSchema,
	StatsResponseSchema,
	VariableCatalogSchema,
	VariableFontDetailSchema,
	VersionResponseSchema,
} from '../schemas/metadata.ts';

type AppContext = Context<AppEnv>;

export class ListFontValuesRoute extends OpenAPIRoute {
	schema = {
		tags: ['Metadata'],
		operationId: 'listFontValues',
		summary: 'List Font Attributes',
		description:
			'Returns one attribute for every font, keyed by font ID. For example, `/fontlist?family` returns the family names. If you omit the query, the response contains the `type` of each font. Requesting multiple attributes returns `400`.',
		request: {
			query: FontlistQuerySchema,
		},
		responses: {
			'200': {
				description: 'Projected font field values keyed by font ID',
				...contentJson(FontlistResponseSchema),
			},
			'400': {
				description:
					'Invalid query parameter or more than one query parameter was supplied',
				...contentJson(ErrorResponseSchema),
			},
		},
	};

	async handle(c: AppContext) {
		return listFontValues(c);
	}
}

export class ListFontsRoute extends OpenAPIRoute {
	schema = {
		tags: ['Metadata'],
		operationId: 'listFonts',
		summary: 'List Fonts',
		description:
			'Returns an array of font families that match the specified queries. Use a comma to match either value (`weights=400,700`) or repeat the query to require both (`weights=400&weights=700`). Filters apply to the family, not to individual files.',
		request: {
			query: FontFilterQuerySchema,
		},
		responses: {
			'200': {
				description: 'Array of font summary objects',
				...contentJson(z.array(FontListItemSchema)),
			},
			'400': {
				description: 'Invalid query parameter',
				...contentJson(ErrorResponseSchema),
			},
		},
	};

	async handle(c: AppContext) {
		return listFonts(c);
	}
}

export class GetFontRoute extends OpenAPIRoute {
	schema = {
		tags: ['Metadata'],
		operationId: 'getFont',
		summary: 'Get a Font by ID',
		description:
			'Returns metadata for a font family and links to its static V5 files. Use `variants[weight][style][subset]` to check whether a file exists. For example, Cardo has a 400 italic face and a 700 normal face, but no 700 italic face. For V6 files, use the package manifest.',
		request: {
			params: IdParamSchema.extend({
				id: IdParamSchema.shape.id.meta({ examples: ['abel'] }),
			}),
		},
		responses: {
			'200': {
				description: 'Font metadata, available variants and Unicode ranges',
				...contentJson(FontDetailSchema),
			},
			'404': {
				description: 'Font not found',
				...contentJson(ErrorResponseSchema),
			},
		},
	};

	async handle(c: AppContext) {
		const data = await this.getValidatedData<typeof this.schema>();
		return getFont(c, data.params.id);
	}
}

export class ResolveFontPackagesRoute extends OpenAPIRoute {
	schema = {
		tags: ['Metadata'],
		operationId: 'resolveFontPackages',
		summary: 'Resolve Font Packages',
		description:
			'Returns package names and versions for up to 100 font IDs. Set `includeRegistry` to `true` to include family summaries. If an ID cannot be resolved, it appears in `failedIds` even when the request succeeds.',
		request: {
			body: contentJson(FontPackageRequestSchema),
		},
		responses: {
			'200': {
				description: 'Resolved package projections and unresolved family IDs',
				...contentJson(FontPackageResponseSchema),
			},
		},
	};

	async handle(c: AppContext) {
		const data = await this.getValidatedData<typeof this.schema>();
		return c.json(await resolveFontPackages(c, data.body));
	}
}

export class ListVariableFontsRoute extends OpenAPIRoute {
	schema = {
		tags: ['Metadata'],
		operationId: 'listVariableFonts',
		summary: 'List Variable Fonts',
		description:
			'Returns a map of font IDs to variable font metadata for all families that support variable axes.',
		responses: {
			'200': {
				description: 'Variable font catalog keyed by font ID',
				...contentJson(VariableCatalogSchema),
			},
		},
	};

	async handle(c: AppContext) {
		return listVariableFonts(c);
	}
}

export class GetVariableFontRoute extends OpenAPIRoute {
	schema = {
		tags: ['Metadata'],
		operationId: 'getVariableFont',
		summary: 'Get Variable Font Axes',
		description:
			'Returns the axes supported by a family, keyed by tag. A family can support a narrower range than the axis registry defines. Convert `min`, `max`, `default` and `step` from strings to numbers before using them in calculations.',
		request: {
			params: IdParamSchema,
		},
		responses: {
			'200': {
				description: 'Variable font axes metadata',
				...contentJson(VariableFontDetailSchema),
			},
			'404': {
				description: 'Variable metadata not found for this font',
				...contentJson(ErrorResponseSchema),
			},
			'502': {
				description:
					'Published variable package manifest unavailable or invalid',
				...contentJson(ErrorResponseSchema),
			},
		},
	};

	async handle(c: AppContext) {
		const data = await this.getValidatedData<typeof this.schema>();
		return getVariableFont(c, data.params.id);
	}
}

export class ListAxisRegistryRoute extends OpenAPIRoute {
	schema = {
		tags: ['Metadata'],
		operationId: 'listAxisRegistry',
		summary: 'Get the Axis Registry',
		description:
			'Returns axis definitions keyed by tag. Filter by `tag` or `name` using repeated queries or comma-separated values. If you specify both, the response includes axes that match either query.',
		request: {
			query: AxisRegistryQuerySchema,
		},
		responses: {
			'200': {
				description: 'Axis registry keyed by axis tag',
				...contentJson(AxisRegistryCatalogSchema),
			},
			'404': {
				description: 'No matching axes found',
				...contentJson(ErrorResponseSchema),
			},
			'400': {
				description: 'Invalid query parameter',
				...contentJson(ErrorResponseSchema),
			},
		},
	};

	async handle(c: AppContext) {
		return listAxisRegistry(c);
	}
}

export class ListStatsRoute extends OpenAPIRoute {
	schema = {
		tags: ['Metadata'],
		operationId: 'listStats',
		summary: 'List Download Statistics',
		description:
			'Returns npm downloads and jsDelivr requests keyed by font ID. These counts do not represent unique users.',
		responses: {
			'200': {
				description: 'Download statistics keyed by font ID',
				...contentJson(StatsMapSchema),
			},
		},
	};

	async handle(c: AppContext) {
		return listStats(c);
	}
}

export class GetStatsBadgeRoute extends OpenAPIRoute {
	schema = {
		tags: ['Metadata'],
		operationId: 'getStatsBadge',
		summary: 'Get a Download Badge',
		description:
			'Returns JSON for a Shields endpoint badge, not an image. For example, `npm-monthly` gives the monthly npm downloads across all families.',
		request: {
			params: z.object({ metric: StatsBadgeMetricSchema }),
		},
		responses: {
			'200': {
				description: 'Shields endpoint badge data',
				...contentJson(StatsBadgeSchema),
			},
			'400': {
				description: 'Invalid badge metric',
				...contentJson(ErrorResponseSchema),
			},
		},
	};

	async handle(c: AppContext) {
		const data = await this.getValidatedData<typeof this.schema>();
		return getStatsBadge(c, data.params.metric);
	}
}

export class GetFontStatsRoute extends OpenAPIRoute {
	schema = {
		tags: ['Metadata'],
		operationId: 'getFontStats',
		summary: 'Get Font Download Statistics',
		description:
			'Returns npm downloads and jsDelivr requests for the static and variable packages of one family. For example, `total.npmDownloadMonthly` combines monthly npm downloads for both packages. These counts do not represent unique users.',
		request: {
			params: IdParamSchema,
		},
		responses: {
			'200': {
				description: 'Font download statistics',
				...contentJson(StatsResponseSchema),
			},
			'404': {
				description: 'Font not found',
				...contentJson(ErrorResponseSchema),
			},
		},
	};

	async handle(c: AppContext) {
		const data = await this.getValidatedData<typeof this.schema>();
		return getFontStats(c, data.params.id);
	}
}

export class GetFontVersionsRoute extends OpenAPIRoute {
	schema = {
		tags: ['Metadata'],
		operationId: 'getFontVersions',
		summary: 'Get Package Versions',
		description:
			'Returns the published version list for a font family, including both static and variable package versions when available.',
		request: {
			params: FamilyParamSchema,
		},
		responses: {
			'200': {
				description: 'Version information',
				...contentJson(VersionResponseSchema),
			},
			'404': {
				description: 'Font not found',
				...contentJson(ErrorResponseSchema),
			},
		},
	};

	async handle(c: AppContext) {
		const data = await this.getValidatedData<typeof this.schema>();
		return getFontVersions(c, data.params.id);
	}
}
