import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';

import { NewsletterIssuePage } from './NewsletterIssuePage';

it('attributes outbound archive links without retagging internal or attributed links', () => {
	const body = `[Story](https://example.org/read?q=a%20b#type)

[Font](https://fontsource.org/fonts/roboto)

[Demo](//example.org/demo)

[Tools](/tools)

[Credit](https://example.org/?utm_source=author)`;
	const html = renderToStaticMarkup(
		<MemoryRouter>
			<NewsletterIssuePage
				issue={{
					number: 4,
					date: '2026-12-31',
					dateLabel: 'Dec 31, 2026',
					title: 'Digest',
					body,
				}}
			/>
		</MemoryRouter>,
	);
	expect(html).toContain(
		'href="https://example.org/read?q=a%20b&amp;utm_source=fontsource-digest&amp;utm_medium=referral#type"',
	);
	expect(html).toContain('href="https://fontsource.org/fonts/roboto"');
	expect(html).toContain(
		'href="https://example.org/demo?utm_source=fontsource-digest&amp;utm_medium=referral"',
	);
	expect(html).toContain('href="/tools"');
	expect(html).toContain('href="https://example.org/?utm_source=author"');
});
