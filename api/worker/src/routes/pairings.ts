import {
	FontPairingsSchema,
	PairingQuerySchema,
} from '@fontsource-utils/formats/pairings';
import { OpenAPIRoute } from 'chanfana';
import type { Context } from 'hono';

import type { AppEnv } from '../env.ts';
import { getPairings } from '../features/metadata/pairings.ts';
import {
	errorExample,
	FamilyParamSchema,
	jsonExample,
} from '../schemas/common.ts';

const example = {
	id: 'fira-code',
	name: 'Fira Code',
	classification: 'monospace',
	version: '6.0.0',
	variable: false,
	weight: 600,
	italic: false,
	files: [{ file: 'fira-code-latin-600-normal.woff2', range: 'U+0020-007E' }],
};
const sans = {
	...example,
	id: 'fira-sans',
	name: 'Fira Sans',
	classification: 'sans-serif',
	weight: 400,
	files: [{ file: 'fira-sans-latin-400-normal.woff2', range: 'U+0020-007E' }],
};
const sample = {
	language: 'en',
	text: {
		heading: 'The quiet outdoors',
		body: 'Field notes, walking routes and places to stay a little longer.',
	},
};

export class GetFontPairingsRoute extends OpenAPIRoute {
	override schema = {
		tags: ['Metadata'],
		operationId: 'getFontPairings',
		summary: 'Get Font Pairings',
		description:
			'Returns ordered companions for each use of a published family. Choose a language and optional weight or italic style for the selected family. Unsupported samples or styles have no companions. Never send custom text.',
		request: { params: FamilyParamSchema, query: PairingQuerySchema },
		responses: {
			'200': {
				description: 'Published pairings by role of the selected family',
				...jsonExample(FontPairingsSchema, {
					id: 'fira-code',
					name: 'Fira Code',
					defaultRole: 'body',
					heading: { ...sample, anchor: example, companions: [sans] },
					body: {
						...sample,
						anchor: {
							...example,
							weight: 400,
							files: [
								{
									file: 'fira-code-latin-400-normal.woff2',
									range: 'U+0020-007E',
								},
							],
						},
						companions: [sans],
					},
				}),
			},
			'304': { description: 'Not modified (conditional request)' },
			'400': {
				description: 'Invalid family or selection',
				...errorExample(400, 'Bad Request. Invalid selection.'),
			},
			'404': {
				description: 'No published pairings',
				...errorExample(404, 'No published pairings for this family.'),
			},
			'502': {
				description: 'Invalid or unavailable published data',
				...errorExample(502, 'Bad Gateway. Invalid pairing snapshot.'),
			},
		},
	};
	override async handle(c: Context<AppEnv>) {
		const {
			params: { id },
			query,
		} = await this.getValidatedData<typeof this.schema>();
		return c.json(await getPairings(c.env, id, query));
	}
}
