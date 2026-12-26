import { expect, it } from 'vitest';

import { planOwnership } from './lifecycle.ts';

const previous = {
	google: new Set(['retained', 'withdrawn']),
	fontsource: new Set(['promoted', 'held', 'community']),
	'google-icons': new Set(['icons']),
};

it('reserves held takeovers without promoting them', () => {
	const plan = planOwnership(previous, {
		type: 'full',
		google: new Set(['retained', 'promoted', 'new']),
		heldMigrations: ['held'],
	});
	expect(plan.promoted).toEqual(new Set(['promoted']));
	expect(plan.withdrawn).toEqual(new Set(['withdrawn']));
	expect(plan.community).toEqual(new Set(['community', 'withdrawn']));
	expect(plan.reserved).toEqual(
		new Set(['retained', 'new', 'held', 'promoted']),
	);
});

it('never infers a Google withdrawal from community inputs', () => {
	const plan = planOwnership(previous, {
		type: 'community',
		heldMigrations: ['held'],
	});
	expect(plan.withdrawn.size).toBe(0);
	expect(plan.reserved).toEqual(new Set(['retained', 'withdrawn', 'held']));
});

it('rejects an empty Google snapshot instead of withdrawing the catalog', () => {
	expect(() =>
		planOwnership(previous, {
			type: 'full',
			google: new Set(),
			heldMigrations: [],
		}),
	).toThrow('No Google font families found');
});
