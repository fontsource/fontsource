import { parseJson } from '@fontsource-utils/formats/json';
import { logger } from '@fontsource-utils/telemetry/logger';
import { z } from 'zod';

import { cacheHeaders, PUBLIC_ORIGIN } from '@/utils/cache';

// Optional Worker secrets: an unconfigured deployment still serves the archive.
type SignupEnv = Pick<Env, 'NEWSLETTER_LIMIT'> & {
	PLUNK_SECRET_KEY?: string;
	PLUNK_CONFIRMATION_TEMPLATE?: string;
	TURNSTILE_SITE_KEY?: string;
	TURNSTILE_SECRET_KEY?: string;
};

export function signupSiteKey(env: SignupEnv) {
	return env.NEWSLETTER_LIMIT &&
		env.PLUNK_SECRET_KEY &&
		env.PLUNK_CONFIRMATION_TEMPLATE &&
		env.TURNSTILE_SECRET_KEY
		? env.TURNSTILE_SITE_KEY || null
		: null;
}

const signup = z.object({
	email: z.string().trim().max(254).pipe(z.email()),
	token: z.string().min(1).max(2048),
});

const newsletterRequest = z.union([
	signup,
	z.object({ confirm: z.string().regex(/^[\w-]{1,128}$/) }),
]);

const challengeResponse = z.object({
	success: z.boolean(),
	hostname: z.string().optional(),
	action: z.string().optional(),
	'error-codes': z.array(z.string()).optional(),
});
const accepted = z.object({
	success: z.literal(true),
	data: z.object({
		emails: z.tuple([z.object({ status: z.enum(['queued', 'throttled']) })]),
	}),
});

function reply(status: number) {
	return new Response(null, { status, headers: cacheHeaders.noStore });
}

function unavailable(stage: string, status?: number) {
	logger.warn('Newsletter signup unavailable', {
		operation: 'newsletter.signup',
		stage,
		status,
	});
	return reply(503);
}

export async function requestSubscription(request: Request, env: SignupEnv) {
	if (request.method !== 'POST') {
		return reply(405);
	}
	if (!env.NEWSLETTER_LIMIT || !signupSiteKey(env)) {
		return unavailable('configuration');
	}
	const ip = request.headers.get('CF-Connecting-IP');
	if (!ip || request.headers.get('Origin') !== PUBLIC_ORIGIN) {
		return reply(403);
	}
	if (request.headers.get('Content-Type') !== 'application/json') {
		return reply(415);
	}
	// A streamed request can omit Content-Length. Bound the bytes we actually read.
	let payload: unknown;
	try {
		const body = new Uint8Array(4096);
		let size = 0;
		for await (const chunk of request.body ?? []) {
			if (size + chunk.byteLength > body.length) {
				return reply(413);
			}
			body.set(chunk, size);
			size += chunk.byteLength;
		}
		payload = parseJson(new TextDecoder().decode(body.subarray(0, size)));
	} catch {
		return reply(400);
	}
	const input = newsletterRequest.safeParse(payload);
	if (!input.success) {
		return reply(400);
	}

	let stage = 'rate-limit';
	try {
		const limit = await env.NEWSLETTER_LIMIT.limit({ key: ip });
		if (!limit.success) {
			return reply(429);
		}

		const plunk = {
			redirect: 'error',
			headers: {
				Authorization: `Bearer ${env.PLUNK_SECRET_KEY}`,
				'Content-Type': 'application/json',
			},
		} satisfies RequestInit;

		if ('confirm' in input.data) {
			stage = 'confirmation';
			const id = input.data.confirm;
			const response = await fetch(
				`https://next-api.useplunk.com/contacts/${id}`,
				{
					...plunk,
					method: 'PATCH',
					body: JSON.stringify({ subscribed: true }),
					signal: AbortSignal.timeout(10000),
				},
			);
			if (response.status === 404) {
				return reply(400);
			}
			const confirmed = z.object({
				id: z.literal(id),
				subscribed: z.literal(true),
			});
			if (!response.ok || !confirmed.safeParse(await response.json()).success) {
				return unavailable(stage, response.status);
			}
			return reply(204);
		}

		const { email, token } = input.data;
		stage = 'turnstile';
		const verification = await fetch(
			'https://challenges.cloudflare.com/turnstile/v0/siteverify',
			{
				method: 'POST',
				redirect: 'error',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					secret: env.TURNSTILE_SECRET_KEY,
					response: token,
					remoteip: ip,
				}),
				signal: AbortSignal.timeout(5000),
			},
		);
		if (!verification.ok) {
			return unavailable(stage, verification.status);
		}
		const challenge = challengeResponse.parse(await verification.json());
		if (challenge['error-codes']?.includes('internal-error')) {
			return unavailable(stage, verification.status);
		}
		if (
			challenge.success !== true ||
			challenge.hostname !== new URL(PUBLIC_ORIGIN).hostname ||
			challenge.action !== 'newsletter'
		) {
			return reply(403);
		}

		// Omit subscribed: new contacts start unsubscribed; existing consent is preserved.
		stage = 'plunk';
		const response = await fetch('https://next-api.useplunk.com/v1/send', {
			...plunk,
			method: 'POST',
			body: JSON.stringify({
				to: email,
				template: env.PLUNK_CONFIRMATION_TEMPLATE,
				tracking: false,
				delivery: { throttle: '15m' },
			}),
			signal: AbortSignal.timeout(10000),
		});
		if (!response.ok || !accepted.safeParse(await response.json()).success) {
			return unavailable(stage, response.status);
		}
		return reply(202);
	} catch {
		return unavailable(stage);
	}
}
