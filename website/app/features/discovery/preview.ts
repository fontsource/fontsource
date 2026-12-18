import type { ListRegistryLanguagesResponse } from '@fontsource-utils/api';

import { previewText } from '@/utils/preview-text';
import type { SearchObject } from './observables';

type Language = ListRegistryLanguagesResponse[number];

export const selectedLanguages = (
	languages: ListRegistryLanguagesResponse,
	ids: string[] = [],
) =>
	ids
		.map((id) => languages.find((language) => language.id === id))
		.filter((language) => language !== undefined);

export function catalogPreview(
	preview: SearchObject['preview'],
	languages: Language[],
) {
	const scope = languages.map(({ id }) => id).join(',');
	const current = preview.forLanguages === scope;
	const language = current
		? languages.find(({ id }) => id === preview.languageId)
		: (languages.find(({ sampleText }) => sampleText?.short) ?? languages[0]);
	const sample = language?.sampleText?.short;
	const value = current ? preview.presetValue : sample;
	const label = current
		? preview.presetLabel
		: languages.length > 1
			? (language?.preferredName ?? language?.name)
			: undefined;
	return {
		scope,
		label: preview.customValue
			? 'Custom'
			: (label ?? (scope ? 'Sample' : previewText.search.default.label)),
		languageId: preview.customValue ? undefined : language?.id,
		text: preview.customValue || (scope ? value : undefined),
		preset: current ? preview.presetValue : previewText.search.default.value,
	};
}

// Only offer generated text for an exact locale. Falling back to another
// language or script would make the comparison misleading.
export function localeSamples({ id, language, script }: Language) {
	if (id !== `${language}_${script}` || !/^[a-z]{2,3}$/.test(language)) {
		return [];
	}
	const tag = `${language}-${script}`;
	if (!Intl.DateTimeFormat.supportedLocalesOf([tag]).length) {
		return [];
	}
	const date = new Intl.DateTimeFormat(tag, {
		dateStyle: 'full',
		timeZone: 'UTC',
	});
	const locale = new Intl.Locale(date.resolvedOptions().locale).maximize();
	if (locale.language !== language || locale.script !== script) {
		return [];
	}
	const samples = [
		{ label: 'Date', value: date.format(Date.UTC(2026, 8, 12)) },
	];
	if (
		Intl.DisplayNames.supportedLocalesOf([tag]).length &&
		Intl.ListFormat.supportedLocalesOf([tag]).length
	) {
		const names = new Intl.DisplayNames(tag, {
			type: 'region',
			fallback: 'none',
		});
		const places = ['IS', 'NO', 'SE'].map((region) => names.of(region));
		if (places.every((name) => name !== undefined)) {
			samples.push({
				label: 'Places',
				value: new Intl.ListFormat(tag).format(places),
			});
		}
	}
	return samples;
}
