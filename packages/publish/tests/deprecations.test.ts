import { expect, it } from 'vitest';

import { planDeprecations } from '../src/deprecations.ts';

it('warns only for published scopes of retired families and names available successors', () => {
	const plan = planDeprecations(
		{
			old: { retired: true, replacements: ['one', 'two'] },
			legacy: { replacements: ['one'] },
			waiting: { retired: true, replacements: ['not-yet-published'] },
		},
		{
			old: { static: '5.2.0', variable: '6.0.0' },
			legacy: { static: '6.0.0' },
			waiting: { static: '6.0.0' },
			one: { static: '6.0.0', variable: '6.0.0' },
			two: { static: '6.0.0' },
		},
	);
	const message =
		'This family will no longer receive updates. Use @fontsource-variable/one or @fontsource/two instead. https://fontsource.org/fonts/old';
	expect(plan).toEqual([
		{ name: '@fontsource/old', message },
		{ name: '@fontsource-variable/old', message },
	]);
});
