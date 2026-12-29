import { http, server } from '@fontsource-utils/testing/http';
import { expect, it } from 'vitest';

import { requestSubscription, signupSiteKey } from './signup.server';

const env = {
	NEWSLETTER_LIMIT: { limit: async () => ({ success: true }) },
	PLUNK_SECRET_KEY: 'test-key',
	PLUNK_CONFIRMATION_TEMPLATE: 'confirmation',
	TURNSTILE_SITE_KEY: 'site',
	TURNSTILE_SECRET_KEY: 'secret',
};
const siteverify = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const send = 'https://next-api.useplunk.com/v1/send';
const verified = {
	success: true,
	hostname: 'fontsource.org',
	action: 'newsletter',
};

function submission(email = 'reader@example.com') {
	const body = JSON.stringify({ email, token: 'challenge' });
	return new Request('https://fontsource.org/resources/newsletter', {
		method: 'POST',
		headers: {
			Origin: 'https://fontsource.org',
			'CF-Connecting-IP': '192.0.2.1',
			'Content-Type': 'application/json',
		},
		body,
	});
}

it('rejects requests with missing credentials', async () => {
	const incomplete = { ...env, PLUNK_SECRET_KEY: undefined };
	expect(signupSiteKey(incomplete)).toBeNull();
	expect((await requestSubscription(submission(), incomplete)).status).toBe(
		503,
	);
});

it('rejects invalid input, cross-origin posts and excessive attempts before contacting providers', async () => {
	expect(
		(await requestSubscription(submission('not-an-address'), env)).status,
	).toBe(400);
	const foreign = submission();
	foreign.headers.set('Origin', 'https://example.org');
	expect((await requestSubscription(foreign, env)).status).toBe(403);
	const limited = await requestSubscription(submission(), {
		...env,
		NEWSLETTER_LIMIT: { limit: async () => ({ success: false }) },
	});
	expect(limited.status).toBe(429);
});

it('rejects an oversized body even without Content-Length', async () => {
	const response = await requestSubscription(submission('x'.repeat(4097)), env);
	expect(response.status).toBe(413);
});

it.each([
	{ success: false },
	{ ...verified, action: 'other' },
	{ ...verified, hostname: 'example.org' },
])('requires a valid newsletter challenge: %o', async (result) => {
	server.use(http.post(siteverify, () => Response.json(result)));
	expect((await requestSubscription(submission(), env)).status).toBe(403);
});

it('distinguishes a Turnstile outage from a rejected challenge', async () => {
	server.use(
		http.post(siteverify, () =>
			Response.json({ success: false, 'error-codes': ['internal-error'] }),
		),
	);
	expect((await requestSubscription(submission(), env)).status).toBe(503);
});

it.each(['queued', 'throttled'])(
	'requests confirmation without changing consent or exposing %s status',
	async (status) => {
		server.use(
			http.post(siteverify, async ({ request }) => {
				expect(await request.json()).toEqual({
					secret: 'secret',
					response: 'challenge',
					remoteip: '192.0.2.1',
				});
				return Response.json(verified);
			}),
			http.post(send, async ({ request }) => {
				expect(request.headers.get('Authorization')).toBe('Bearer test-key');
				expect(await request.json()).toEqual({
					to: 'reader@example.com',
					template: 'confirmation',
					tracking: false,
					delivery: { throttle: '15m' },
				});
				return Response.json({
					success: true,
					data: {
						emails: [{ status, contact: { email: 'reader@example.com' } }],
					},
				});
			}),
		);
		const response = await requestSubscription(submission(), env);
		expect(response.status).toBe(202);
		expect(response.headers.get('Cache-Control')).toBe('no-store');
		expect(await response.text()).toBe('');
	},
);

it('does not expose Plunk errors or report delivery', async () => {
	server.use(
		http.post(siteverify, () => Response.json(verified)),
		http.post(
			send,
			() => new Response('private provider error', { status: 401 }),
		),
	);
	const response = await requestSubscription(submission(), env);
	expect(response.status).toBe(503);
	expect(await response.text()).toBe('');
});
