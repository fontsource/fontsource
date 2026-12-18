import { expect, it } from 'vitest';

import { createSearchState } from './observables';
import { catalogPreview } from './preview';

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
