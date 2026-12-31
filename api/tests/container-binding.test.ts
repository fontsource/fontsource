import { describe, expect, it } from 'vitest';

import { readBuildErrorMessage } from '../worker/src/container/binding.ts';
import { parseEnv } from '../worker/src/env.ts';
import { testEnv } from './helpers.ts';

describe('container binding error parsing', () => {
	it('prefers structured JSON error messages', async () => {
		const response = new Response(
			JSON.stringify({ error: 'builder exploded' }),
			{
				status: 500,
				statusText: 'Internal Server Error',
				headers: {
					'Content-Type': 'application/json',
				},
			},
		);

		await expect(readBuildErrorMessage(response)).resolves.toBe(
			'builder exploded',
		);
	});

	it.each(['plain boom', '{"error":42}'])(
		'preserves unrecognized error bodies: %s',
		async (body) => {
			const response = new Response(body, {
				status: 500,
				statusText: 'Internal Server Error',
			});

			await expect(readBuildErrorMessage(response)).resolves.toBe(body);
		},
	);

	it('falls back to the HTTP status text when the body is empty', async () => {
		const response = new Response(null, {
			status: 500,
			statusText: 'Internal Server Error',
		});

		await expect(readBuildErrorMessage(response)).resolves.toBe(
			'Internal Server Error',
		);
	});

	it('fails fast when a required Worker binding is missing', () => {
		const missingFontsEnv = {
			...testEnv,
			FONTS: undefined,
		};

		expect(() => parseEnv(missingFontsEnv)).toThrow(
			'Missing Worker binding: FONTS',
		);
	});
});
