import { expect, it } from 'vitest';

import { automaticPreview } from './automatic-preview';
import { createSearchState } from './observables';
import { catalogPreview } from './preview';

it('keeps whole words and accents in automatic language samples', () => {
	const font = { id: 'demo' };
	const index = { fallbacks: {}, missing: { demo: '\u0304\u0331，' } };
	expect(automaticPreview(font, 'te wha\u0304nau', index)).toBe('te whānau');
	expect(automaticPreview(font, 'nu mu\u0331i ra zoo', index)).toBe('ra zoo');
	expect(automaticPreview(font, 'nu mu\u0331i', index)).toBe('n u m i');
	expect(automaticPreview(font, '人皆生而自由，平等', index)).toBe(
		'人皆生而自由',
	);
});

it('uses the family specimen when the selected language has no usable words', () => {
	const font = { id: 'demo', sampleText: { short: '𑿕𑿖𑿗' } };
	const index = { fallbacks: {}, missing: { demo: 'வகச' } };
	expect(automaticPreview(font, 'வடக்குக் காற்றும் சூரியனும்', index)).toBe('𑿕𑿖𑿗');
});

it('hands off the sampled language or a single explicit filter, never a guess', () => {
	const { preview } = createSearchState();
	const ainu = {
		id: 'ain_Latn',
		name: 'Ainu',
		language: 'ain',
		script: 'Latn',
	};
	const abaza = {
		id: 'abq_Cyrl',
		name: 'Abaza',
		language: 'abq',
		script: 'Cyrl',
	};
	const french = {
		id: 'fr_Latn',
		name: 'French',
		language: 'fr',
		script: 'Latn',
		sampleText: { short: 'Bonjour' },
	};
	expect(catalogPreview(preview, [ainu, french])).toMatchObject({
		text: 'Bonjour',
		languageId: 'fr_Latn',
	});
	expect(catalogPreview(preview, [ainu]).languageId).toBe(ainu.id);
	expect(catalogPreview(preview, [ainu, abaza]).languageId).toBeUndefined();
	expect(
		catalogPreview({ ...preview, customValue: 'Hello' }, [french]),
	).toMatchObject({
		text: 'Hello',
		languageId: undefined,
	});
});
