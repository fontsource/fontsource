import { expect, it } from 'vitest';

import { forEachConcurrent } from './concurrency.ts';

it('stops queued work and drains active writes before reporting the first failed input', async () => {
	const first = Promise.withResolvers<void>();
	const started: number[] = [];
	const result = forEachConcurrent(
		[0, 1, 2],
		(index) => {
			started.push(index);
			if (index === 0) {
				return first.promise;
			}
			throw new Error('second');
		},
		2,
	);
	const failure = expect(result).rejects.toThrow('first');
	first.reject(new Error('first'));
	await failure;
	expect(started).toEqual([0, 1]);
});
