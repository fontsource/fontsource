import { expect, it } from 'vitest';

import { filterFailureProperties } from './failure-properties';

it('keeps cookieless exception diagnostics without SDK campaign or referrer data', () => {
	const diagnostic = {
		token: 'project',
		distinct_id: '$posthog_cookieless',
		$cookieless_mode: true,
		$exception_list: [{ type: 'Error' }],
		operation: 'convert',
		source: 'font-tools',
		reason: 'TypeError',
	};
	const properties = {
		...diagnostic,
		$current_url: 'https://example.org/private',
		$pathname: '/private',
		$referrer: 'https://example.org/?private',
		utm_content: 'private',
		mc_cid: 'private',
		future_campaign: 'private',
	};
	filterFailureProperties(properties);
	expect(properties).toEqual(diagnostic);
});
