import { PackageVersionSchema } from '@fontsource-utils/registry/published-packages';
import { contentJson, OpenAPIRoute } from 'chanfana';
import type { Context } from 'hono';
import { z } from 'zod';

import { requirePackageFileList } from '../../../shared/upstream.ts';
import { UPSTREAM_URLS } from '../constants.ts';
import type { AppEnv } from '../env.ts';
import { getDownloadAsset } from '../features/cdn/handler.ts';
import { resolveVersionTag } from '../features/font-tag.ts';
import { getPublishedVersions } from '../features/metadata/store.ts';
import {
	ErrorResponseSchema,
	FamilyParamSchema,
	FileRedirectParamSchema,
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
			params: FamilyParamSchema,
			query: z.object({
				static: PackageVersionSchema.optional(),
				variable: PackageVersionSchema.optional(),
			}),
		},
		responses: {
			'200': {
				description: 'Zip archive of the latest font family',
				content: {
					'application/zip': {
						schema: z.string(),
					},
				},
			},
			'202': {
				description: 'Archive build accepted and still in progress',
				...contentJson(BuildInProgressSchema),
			},
			'304': {
				description: 'Not modified (conditional request)',
			},
			'404': {
				description: 'Font not found',
				...contentJson(ErrorResponseSchema),
			},
			'502': {
				description: 'Build failed to produce the archive',
				...contentJson(ErrorResponseSchema),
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
		summary: 'Legacy Font File Redirect',
		description:
			'Backward-compatible redirect from the old `/v1/fonts/:id/:file` layout ' +
			'to the public jsDelivr CDN.',
		request: {
			params: FileRedirectParamSchema,
		},
		responses: {
			'301': {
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
