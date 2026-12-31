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

const signup = { email: 'reader@example.com', token: 'challenge' };

function submission(payload: typeof signup | { confirm: string } = signup) {
	const body = JSON.stringify(payload);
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
	const invalid = submission({ ...signup, email: 'not-an-address' });
	expect((await requestSubscription(invalid, env)).status).toBe(400);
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
	const response = await requestSubscription(
		submission({ confirm: 'x'.repeat(4097) }),
		env,
	);
	expect(response.status).toBe(413);
});

it.each([
	{ success: false },
	{ success: true },
	{ ...verified, action: 'other' },
	{ ...verified, hostname: 'example.org' },
])('requires a valid newsletter challenge: %o', async (result) => {
	server.use(http.post(siteverify, () => Response.json(result)));
	expect((await requestSubscription(submission(), env)).status).toBe(403);
});

it.each([
	{ success: false, 'error-codes': ['internal-error'] },
	{ ...verified, 'error-codes': 'invalid' },
])(
	'treats unavailable or malformed Turnstile replies as an outage: %o',
	async (result) => {
		server.use(http.post(siteverify, () => Response.json(result)));
		expect((await requestSubscription(submission(), env)).status).toBe(503);
	},
);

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

const confirm = 'cnt_abc123';
const contact = `https://next-api.useplunk.com/contacts/${confirm}`;

it('confirms only the requested Plunk contact without exposing its details', async () => {
	server.use(
		http.patch(contact, async ({ request }) => {
			expect(request.headers.get('Authorization')).toBe('Bearer test-key');
			expect(await request.json()).toEqual({ subscribed: true });
			return Response.json({
				id: confirm,
				email: 'reader@example.com',
				subscribed: true,
			});
		}),
	);
	const response = await requestSubscription(submission({ confirm }), env);
	expect(response.status).toBe(204);
	expect(response.headers.get('Cache-Control')).toBe('no-store');
	expect(await response.text()).toBe('');
});

it('rejects invalid contact IDs before contacting Plunk', async () => {
	const invalid = submission({ confirm: '../other' });
	expect((await requestSubscription(invalid, env)).status).toBe(400);
});

it.each([
	[404, 400],
	[200, 503],
])(
	'does not claim success when Plunk returns an unconfirmed contact or error (%i)',
	async (status, expected) => {
		server.use(
			http.patch(contact, () =>
				Response.json({ id: confirm, subscribed: false }, { status }),
			),
		);
		const response = await requestSubscription(submission({ confirm }), env);
		expect(response.status).toBe(expected);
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
