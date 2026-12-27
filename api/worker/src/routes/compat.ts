import { OpenAPIRoute } from 'chanfana';
import type { Context } from 'hono';
import { z } from 'zod';

import { requirePackageFileList } from '../../../shared/upstream.ts';
import { UPSTREAM_URLS } from '../constants.ts';
import type { AppEnv } from '../env.ts';
import { getDownloadAsset } from '../features/cdn/handler.ts';
import { resolveVersionTag } from '../features/font-tag.ts';
import { getPublishedVersions } from '../features/metadata/store.ts';
import {
	ExactVersionSchema,
	errorExample,
	FamilyParamSchema,
	FileRedirectParamSchema,
	jsonExample,
} from '../schemas/common.ts';
import { notFound } from '../utils/errors.ts';

type AppContext = Context<AppEnv>;

const BuildInProgressSchema = z.object({
	state: z.literal('building'),
	version: z.string(),
});

export class DownloadFontRoute extends OpenAPIRoute {
	schema = {
		tags: ['Downloads'],
		operationId: 'downloadFont',
		summary: 'Download a Font Family',
		description:
			'Returns a ZIP archive of the current font packages. To request a specific archive, specify all the package versions you need. Only the current selection can start a new build. If the response is `202`, wait for the interval in `Retry-After` before repeating the request.',
		request: {
			params: FamilyParamSchema.extend({
				id: FamilyParamSchema.shape.id.meta({ examples: ['recursive'] }),
			}),
			query: z.object({
				static: ExactVersionSchema.optional(),
				variable: ExactVersionSchema.optional(),
			}),
		},
		responses: {
			'200': {
				description: 'Zip archive of the latest font family',
				content: {
					'application/zip': {
						schema: z.string().meta({ format: 'binary' }),
					},
				},
			},
			'202': {
				description: 'Archive build accepted and still in progress',
				headers: z.object({
					'Retry-After': z
						.string()
						.describe('Seconds to wait before retrying the same request')
						.meta({ examples: ['3'] }),
				}),
				...jsonExample(BuildInProgressSchema, {
					state: 'building',
					version: '6.0.0',
				}),
			},
			'304': {
				description: 'Not modified (conditional request)',
			},
			'400': {
				description: 'Invalid family ID or package version',
				...errorExample(
					400,
					'Bad Request. query.static: Expected an exact package version.',
				),
			},
			'404': {
				description: 'Font not found',
				...errorExample(404, 'Not Found. Download selection is not available.'),
			},
			'502': {
				description: 'Build failed to produce the archive',
				...errorExample(502, 'Artifact build failed'),
			},
		},
	};

	async handle(c: AppContext) {
		const data = await this.getValidatedData<typeof this.schema>();
		const { id } = data.params;
		return getDownloadAsset(c, id, data.query);
	}
}

export class LegacyFontFileRedirectRoute extends OpenAPIRoute {
	schema = {
		tags: ['Compatibility'],
		operationId: 'legacyFontFileRedirect',
		'x-fontsource-visibility': 'unlisted',
		deprecated: true,
		summary: 'Legacy Font File Redirect',
		description:
			'Existing URLs still redirect to jsDelivr. For new integrations, use `GET /fonts/{tag}/{file}` for individual font files or `GET /v1/download/{id}` for a ZIP archive. Check the package manifest for filenames available in the selected version.',
		request: {
			params: FileRedirectParamSchema,
		},
		responses: {
			'301': {
				headers: z.object({
					Location: z.url().describe('Permanent URL of the requested file'),
				}),
				description: 'Permanent redirect to the public jsDelivr font asset URL',
			},
		},
	};

	async handle(c: AppContext) {
		const data = await this.getValidatedData<typeof this.schema>();
		const { id, file } = data.params;
		const version = resolveVersionTag(
			'5',
			await getPublishedVersions(id, false),
		);

		if (file.endsWith('.woff2') || file.endsWith('.woff')) {
			const files = await requirePackageFileList(id, version);
			if (!files.has(file)) {
				throw notFound('Not Found. File does not exist.');
			}
		}
		return c.redirect(
			`${UPSTREAM_URLS.publicCdn}/fonts/${id}@${version}/${file}`,
			301,
		);
	}
}
