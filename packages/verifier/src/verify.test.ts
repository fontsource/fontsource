import { expect, it } from 'vitest';

import { compare } from './report.ts';
import { affected, specimens } from './specimens.ts';

it('narrows family changes but checks all specimens for shared processors', () => {
	expect(affected(['website/app/root.tsx'])).toEqual([]);
	const family = affected([
		'registry/data/families/google/geist/distribution.json',
	]);
	expect(family.map((s) => s.id)).toEqual(['geist']);
	expect(affected(['packages/core/src/color/inspect.ts'])).toEqual(specimens);
});

it('distinguishes new, existing and resolved failures before grouping browsers', () => {
	const run = (...failing: string[]) => [
		{
			id: 'demo',
			probe: {
				platform: 'linux',
				browsers: ['1', '2', '3'],
				revision: 'x',
				text: 'ab',
				group: 'marks',
				variable: false,
			},
			problems: ['broken asset'],
			renders: ['chromium', 'firefox', 'webkit'].map((browser) => ({
				browser,
				error: failing.includes(browser) ? 'blank' : undefined,
			})),
		},
	];
	expect(compare(run('firefox', 'webkit'), run('chromium', 'webkit'))).toEqual({
		added: ['demo: blank (firefox)'],
		existing: ['demo: blank (webkit)', 'demo: broken asset'],
		resolved: ['demo: blank (chromium)'],
	});
	const failed = run();
	failed[0].renders = [];
	failed[0].problems = ['build failed'];
	expect(compare(failed, run('webkit'))).toEqual({
		added: ['demo: build failed'],
		existing: [],
		resolved: [],
	});
	expect(() => compare(run(), [])).toThrow('Incomplete baseline');
	const other = run();
	other[0].probe.text = 'different';
	expect(() => compare(run(), other)).toThrow('Incompatible baseline');
});
