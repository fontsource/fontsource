import { loadBrokenStatFixture } from '@fontsource-utils/font-fixtures';
import { expect, it, vi } from 'vitest';

import baseline from './font-check.json' with { type: 'json' };
import { checkFont } from './font-check.ts';

vi.mock('./font-check.json', () => ({ default: [] }));

it('requires the original bytes and the complete reviewed diagnostic', async () => {
	const font = loadBrokenStatFixture();
	const errors = [
		'ERROR: STAT: Invalid nameID: 32767',
		'ERROR: Table discarded',
	];
	baseline.push({
		family: 'recursive',
		sha256: [
			'a1ef5dbd1b8c46e37b4d942ab1a2f4bfb17243514a1934d0cfd3542187669b30',
		],
		errors,
	});
	await checkFont(font, 'Recursive');
	// Extra padding changes the digest without changing the OTS diagnostic.
	const padded = Buffer.concat([font, Buffer.from([0])]);
	await expect(checkFont(padded, 'Recursive')).rejects.toThrow('ERROR: STAT');

	errors.reverse();
	await expect(checkFont(font, 'Recursive')).rejects.toThrow('ERROR: STAT');
	errors.pop();
	await expect(checkFont(font, 'Recursive')).rejects.toThrow('ERROR: STAT');
});
