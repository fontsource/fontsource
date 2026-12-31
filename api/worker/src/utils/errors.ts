import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

const validationBody = z.object({
	errors: z
		.array(
			z.object({
				message: z.string(),
				path: z.array(z.union([z.string(), z.number()])).nullish(),
			}),
		)
		.min(1),
});

export const DEFAULT_NOT_FOUND_MESSAGE =
	'Not Found. Please refer to the Fontsource API documentation: https://fontsource.org/docs/api';

export const badRequest = (message: string): HTTPException =>
	new HTTPException(400, { message });

export const notFound = (message: string): HTTPException =>
	new HTTPException(404, { message });

// Distinguish our own gateway diagnostics from arbitrary upstream response text.
export class GatewayError extends HTTPException {}

export const badGateway = (
	message: string,
	options?: ErrorOptions,
): HTTPException => new GatewayError(502, { message, cause: options?.cause });

/**
 * Normalizes thrown errors into the { status, error } JSON envelope.
 *
 * Chanfana v3 wraps validation errors as HTTPException({ res }); the details
 * live in the response body. We parse those out so the API surface stays
 * consistent.
 */
export const toErrorResponse = async (
	c: Context,
	error: unknown,
): Promise<Response> => {
	// Chanfana validation errors: HTTPException with a pre-built response body.
	if (error instanceof HTTPException && error.res) {
		try {
			const result = validationBody.safeParse(await error.res.clone().json());
			if (result.success) {
				const parts = result.data.errors.map(({ message, path }) =>
					Array.isArray(path) && path.length > 0
						? `${path.join('.')}: ${message}`
						: message,
				);
				return c.json(
					{ status: error.status, error: `Bad Request. ${parts.join('; ')}.` },
					error.status,
				);
			}
		} catch {
			// fall through
		}
	}

	const status = error instanceof HTTPException ? error.status : 500;
	const message =
		error instanceof Error ? error.message : 'Internal Server Error.';

	return c.json({ status, error: message }, status);
};
