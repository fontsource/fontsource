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

const accepted = z.object({
	success: z.literal(true),
	data: z.object({
		emails: z.tuple([z.object({ status: z.enum(['queued', 'throttled']) })]),
	}),
});

function reply(status: number) {
	return new Response(null, { status, headers: cacheHeaders.noStore });
}

export async function requestSubscription(request: Request, env: SignupEnv) {
	if (request.method !== 'POST') {
		return reply(405);
	}
	if (!env.NEWSLETTER_LIMIT || !signupSiteKey(env)) {
		return reply(503);
	}
	const ip = request.headers.get('CF-Connecting-IP');
	if (!ip || request.headers.get('Origin') !== PUBLIC_ORIGIN) {
		return reply(403);
	}
	if (request.headers.get('Content-Type') !== 'application/json') {
		return reply(415);
	}
	if (
		Number(request.headers.get('Content-Length') ?? Number.POSITIVE_INFINITY) >
		4096
	) {
		return reply(413);
	}

	const input = signup.safeParse(await request.json().catch(() => null));
	if (!input.success) {
		return reply(400);
	}
	const { email, token } = input.data;

	try {
		const limit = await env.NEWSLETTER_LIMIT.limit({ key: ip });
		if (!limit.success) {
			return reply(429);
		}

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
			return reply(503);
		}
		const challenge = await verification.json<{
			success: boolean;
			hostname: string;
			action: string;
		}>();
		if (
			challenge.success !== true ||
			challenge.hostname !== new URL(PUBLIC_ORIGIN).hostname ||
			challenge.action !== 'newsletter'
		) {
			return reply(403);
		}

		// Omit subscribed: new contacts start unsubscribed; existing consent is preserved.
		const response = await fetch('https://next-api.useplunk.com/v1/send', {
			method: 'POST',
			redirect: 'error',
			headers: {
				Authorization: `Bearer ${env.PLUNK_SECRET_KEY}`,
				'Content-Type': 'application/json',
			},
			body: JSON.stringify({
				to: email,
				template: env.PLUNK_CONFIRMATION_TEMPLATE,
				tracking: false,
				delivery: { throttle: '15m' },
			}),
			signal: AbortSignal.timeout(10000),
		});
		if (!response.ok || !accepted.safeParse(await response.json()).success) {
			return reply(503);
		}
		return reply(202);
	} catch {
		return reply(503);
	}
}
