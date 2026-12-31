import {
	PreparedArtifactIdSchema,
	PreparedArtifactParamsSchema,
	PreparedArtifactPathSchema,
	PreparedArtifactSchema,
} from '@fontsource-utils/formats/prepared-artifacts';
import { OpenAPIRoute } from 'chanfana';
import type { Context } from 'hono';
import { z } from 'zod';

import type { AppEnv } from '../env.ts';
import {
	getPreparedArtifact,
	getPreparedArtifactFile,
} from '../features/registry/artifacts.ts';
import { errorExample, jsonExample } from '../schemas/common.ts';
import {
	artifact,
	fontFile,
	prepared,
	stylesheet,
} from '../schemas/package-examples.ts';

const artifactParams = PreparedArtifactParamsSchema.extend({
	kind: PreparedArtifactParamsSchema.shape.kind.meta({ examples: ['static'] }),
	id: PreparedArtifactParamsSchema.shape.id.meta({ examples: ['abel'] }),
});

const errors = {
	'304': { description: 'Not modified' },
	'400': {
		description: 'Invalid artifact selection',
		...errorExample(
			400,
			'Bad Request. params.kind: Invalid option: expected one of "static"|"variable".',
		),
	},
	'404': {
		description: 'Completed artifact not found',
		...errorExample(404, 'Not Found. Completed font artifacts do not exist.'),
	},
	'502': {
		description: 'Artifact is incomplete or invalid',
		...errorExample(502, 'Bad Gateway. Font artifact manifest is invalid.'),
	},
};

export class GetPreparedArtifactRoute extends OpenAPIRoute {
	override schema = {
		tags: ['Registry'],
		operationId: 'getPreparedArtifact',
		'x-fontsource-visibility': 'unlisted',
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
				...jsonExample(PreparedArtifactSchema, prepared),
			},
			...errors,
		},
	};
	override async handle(c: Context<AppEnv>) {
		const { params, query } = await this.getValidatedData<typeof this.schema>();
		return getPreparedArtifact(c, params.id, params.kind, query.artifact);
	}
}

const stylesheetContent: Record<
	string,
	{ schema: z.ZodString; example?: string }
> = {
	'text/css': { schema: z.string(), example: stylesheet },
};

export class GetPreparedArtifactFileRoute extends OpenAPIRoute {
	override schema = {
		tags: ['CDN'],
		operationId: 'getPreparedArtifactFile',
		'x-fontsource-visibility': 'unlisted',
		summary: 'Get a Web Stylesheet',
		description:
			'Returns a CSS stylesheet from a completed build. Use the stylesheet URL in `files` to request the same build as the web fonts.',
		request: {
			params: artifactParams.extend({
				artifact: PreparedArtifactIdSchema.describe(
					'Copy artifact from Get Web Assets for this family and kind; the example is snapshot-specific',
				).meta({ examples: [artifact] }),
				file: z
					.string()
					.regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]*\.css$/)
					.meta({ examples: ['index.css'] }),
			}),
		},
		responses: {
			'200': {
				description: 'Stylesheet',
				content: stylesheetContent,
			},
			...errors,
		},
	};
	override async handle(c: Context<AppEnv>) {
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
						.meta({ examples: [fontFile] }),
				}),
			},
		};
	}
}
