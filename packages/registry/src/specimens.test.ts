import { expect, it } from 'vitest';

import { fableSample, googleParagraph } from './specimens.ts';

it('keeps a complete Google passage when the fable has no usable opening or title', () => {
	const fallback = googleParagraph({
		specimen_32: 'Unfinished',
		specimen_36: 'Hello.\nHello.',
	});
	const language = {
		language: 'en',
		script: 'Latn',
		name: 'English',
		sampleText: { short: 'Hello.' },
	};
	expect(
		fableSample(
			'en',
			'# Wind\n\nCredit\n\nOnly one sentence.',
			language,
			fallback,
		),
	).toEqual({ paragraph: 'Hello.' });
	expect(
		fableSample(
			'en',
			'# Hello\n\nCredit\n\nOne. Two. Three.',
			language,
			fallback,
		),
	).toEqual({ title: 'Hello', paragraph: 'One. Two.' });
});
