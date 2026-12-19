import {
	publicAxes,
	RegistryAxesSchema,
} from '@fontsource-utils/registry/views';
import type { Context } from 'hono';

import type { AppEnv } from '../../../env.ts';
import { AxisRegistryQuerySchema } from '../../../schemas/metadata.ts';
import { badRequest, notFound } from '../../../utils/errors.ts';
import { readRegistryView } from '../../registry/views.ts';

const queryKeys = AxisRegistryQuerySchema.keyof().array();
const splitValues = (values: string[] = []) =>
	values.flatMap((value) => value.split(',')).filter(Boolean);

/**
 * Lists `/axes`, with optional filtering by axis name or tag.
 */
export const listAxisRegistry = async (
	c: Context<AppEnv>,
): Promise<Response> => {
	const queries = c.req.queries();
	if (!queryKeys.safeParse(Object.keys(queries)).success) {
		throw badRequest('Bad Request. Invalid query parameter.');
	}
	const tagQueries = splitValues(queries.tag);
	const nameQueries = splitValues(queries.name);

	const registry = publicAxes(
		await readRegistryView(c.env.REGISTRY, 'axes.json', RegistryAxesSchema),
	);
	if (!tagQueries.length && !nameQueries.length) {
		return c.json(registry, 200);
	}
	const tagFilter = new Set(tagQueries.map((query) => query.toUpperCase()));
	const nameFilter = new Set(nameQueries.map((query) => query.toLowerCase()));
	const filtered = Object.fromEntries(
		Object.entries(registry).filter(([tag, axis]) => {
			// The legacy endpoint unions `tag` and `name` matches rather than
			// intersecting them.
			return (
				tagFilter.has(tag.toUpperCase()) ||
				nameFilter.has(axis.name.toLowerCase())
			);
		}),
	) as typeof registry;

	if (Object.keys(filtered).length === 0) {
		throw notFound('Not Found. No matching axis found.');
	}

	return c.json(filtered, 200);
};
