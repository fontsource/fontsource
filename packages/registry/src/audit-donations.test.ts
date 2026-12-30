import { http, server } from '@fontsource-utils/testing/http';
import { expect, it } from 'vitest';

import { auditDonations } from './audit-donations.ts';

it('flags redirects and unreviewed hosts without assigning funding to sibling families', async () => {
	const repository = 'https://github.com/example/fonts';
	const donation = {
		name: 'Example',
		url: 'https://github.com/sponsors/example',
	};
	server.use(
		http.get(donation.url, ({ request }) =>
			request.headers.has('authorization')
				? new Response(null, { status: 401 })
				: Response.redirect('https://example.org/give'),
		),
		http.post('https://api.github.com/graphql', () =>
			Response.json({
				data: { r0: { fundingLinks: [{ platform: 'GITHUB' }] }, r1: null },
				errors: [{ type: 'NOT_FOUND' }],
			}),
		),
	);
	const report = await auditDonations(
		[
			{ key: 'google/one', project: { repository, donation } },
			{ key: 'google/two', project: { repository } },
			{
				key: 'google/three',
				project: {
					repository,
					donation: { ...donation, url: 'https://example.org/give' },
				},
			},
			{
				key: 'google/four',
				project: { repository: 'https://www.github.com/example/missing' },
			},
		],
		'test',
	);
	expect(report).toContain('HTTP 302: google/one');
	expect(report).toContain('Review host: google/three');
	expect(report).toContain('Repository unavailable: example/missing');
	expect(report).toContain(
		'[example/fonts](https://github.com/example/fonts): google/two',
	);
});
