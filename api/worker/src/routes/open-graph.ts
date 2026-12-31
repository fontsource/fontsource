import { OpenAPIRoute } from 'chanfana';
import type { Context } from 'hono';
import { z } from 'zod';

import type { AppEnv } from '../env.ts';
import { errorExample, IdParamSchema } from '../schemas/common.ts';

type AppContext = Context<AppEnv>;

export class GetFontOpenGraphRoute extends OpenAPIRoute {
	override schema = {
		tags: ['Open Graph'],
		operationId: 'getFontOpenGraphImage',
		'x-fontsource-visibility': 'unlisted',
		summary: 'Get an Open Graph Image',
		description:
			'Returns a 1200 × 630 PNG image for sharing a font family page.',
		request: {
			params: IdParamSchema,
		},
		responses: {
			'200': {
				description: 'Rendered Open Graph image',
				content: {
					'image/png': {
						schema: z.string().meta({ format: 'binary' }),
					},
				},
			},
			'304': {
				description: 'Not modified (conditional request)',
			},
			'404': {
				description: 'Font not found',
				...errorExample(404, 'Not Found. Font "missing" does not exist.'),
			},
		},
	};

	override async handle(c: AppContext) {
		const data = await this.getValidatedData<typeof this.schema>();
		const { getFontOpenGraphImage } = await import(
			'../features/open-graph/handler.ts'
		);
		return getFontOpenGraphImage(c, data.params.id);
	}
}
