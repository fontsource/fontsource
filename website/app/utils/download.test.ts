import { expect, it } from 'vitest';

import { publishedDownloadQuery } from './download';

it.each([
	[undefined, undefined],
	[{}, undefined],
	[{ static: '5.1.0' }, 'static=5.1.0'],
	[{ variable: '6.0.2' }, 'variable=6.0.2'],
	[{ static: '5.1.0', variable: '6.0.2' }, 'static=5.1.0&variable=6.0.2'],
])('builds a pinned download query for %j', (versions, expected) => {
	expect(publishedDownloadQuery(versions)).toBe(expected);
});
