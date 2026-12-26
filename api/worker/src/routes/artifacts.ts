import {
	PreparedArtifactIdSchema,
	PreparedArtifactParamsSchema,
	PreparedArtifactPathSchema,
	PreparedArtifactSchema,
} from '@fontsource-utils/registry/prepared-artifacts';
import { contentJson, OpenAPIRoute } from 'chanfana';
import type { Context } from 'hono';
import { z } from 'zod';

import type { AppEnv } from '../env.ts';
import {
	getPreparedArtifact,
	getPreparedArtifactFile,
} from '../features/registry/artifacts.ts';
import { ErrorResponseSchema } from '../schemas/common.ts';

const artifactParams = PreparedArtifactParamsSchema.extend({
	id: PreparedArtifactParamsSchema.shape.id.meta({ examples: ['cardo'] }),
});

const errors = {
	'304': { description: 'Not modified' },
	'400': {
		description: 'Invalid artifact selection',
		...contentJson(ErrorResponseSchema),
	},
	'404': {
		description: 'Completed artifact not found',
		...contentJson(ErrorResponseSchema),
	},
	'502': {
		description: 'Artifact is incomplete or invalid',
		...contentJson(ErrorResponseSchema),
	},
};

export class GetPreparedArtifactRoute extends OpenAPIRoute {
	schema = {
		tags: ['Registry'],
		operationId: 'getPreparedArtifact',
		summary: 'Get Web Assets',
		description:
			'Returns the stylesheets and WOFF2 files for a completed build, even before publication on npm. Use the URLs in `files` to download the assets. Specify `artifact` to retrieve an earlier build.',
		request: {
			params: artifactParams,
			query: z.object({ artifact: PreparedArtifactIdSchema.optional() }),
		},
		responses: {
			'200': {
				description: 'Frozen metadata and downloadable web assets',
				...contentJson(PreparedArtifactSchema),
			},
			...errors,
		},
	};
	async handle(c: Context<AppEnv>) {
		const { params, query } = await this.getValidatedData<typeof this.schema>();
		return getPreparedArtifact(c, params.id, params.kind, query.artifact);
	}
}

export class GetPreparedArtifactFileRoute extends OpenAPIRoute {
	schema = {
		tags: ['CDN'],
		operationId: 'getPreparedArtifactFile',
		summary: 'Get a Web Stylesheet',
		description:
			'Returns a CSS stylesheet from a completed build. Use the stylesheet URL in `files` to request the same build as the web fonts.',
		request: {
			params: artifactParams.extend({
				artifact: PreparedArtifactIdSchema.describe(
					'Use the artifact digest from the completed build response',
				).meta({ examples: ['ARTIFACT_ID'] }),
				file: z
					.string()
					.regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]*\.css$/)
					.meta({ examples: ['index.css'] }),
			}),
		},
		responses: {
			'200': {
				description: 'Stylesheet',
				content: { 'text/css': { schema: z.string() } } as Record<
					string,
					{ schema: z.ZodString }
				>,
			},
			...errors,
		},
	};
	async handle(c: Context<AppEnv>) {
		const { params } = await this.getValidatedData<typeof this.schema>();
		const path = PreparedArtifactPathSchema.parse(
			params.file.endsWith('.woff2') ? `files/${params.file}` : params.file,
		);
		return getPreparedArtifactFile(
			c,
			params.id,
			params.kind,
			params.artifact,
			path,
		);
	}
}

export class GetPreparedArtifactFontRoute extends GetPreparedArtifactFileRoute {
	constructor(
		...args: ConstructorParameters<typeof GetPreparedArtifactFileRoute>
	) {
		super(...args);
		this.schema = {
			...this.schema,
			operationId: 'getPreparedArtifactFont',
			summary: 'Get a Web Font',
			description:
				'Returns a WOFF2 file from a completed build. Use the URL in `files` to select the correct artifact ID and filename.',
			responses: {
				...errors,
				'200': {
					description: 'WOFF2 font',
					content: {
						'font/woff2': { schema: z.string().meta({ format: 'binary' }) },
					},
				},
			},
			request: {
				params: this.schema.request.params.extend({
					file: z
						.string()
						.regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]*\.woff2$/)
						.describe('Use the WOFF2 filename from the same build')
						.meta({ examples: ['FONT_FILE.woff2'] }),
				}),
			},
		};
	}
}
