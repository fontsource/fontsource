import type { ListRegistryLanguagesResponse } from '@fontsource-utils/api';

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
	const language =
		languages.length === 1
			? languages[0]
			: languages.find(({ sampleText }) => sampleText?.short);
	return {
		text: preview.customValue || language?.sampleText?.short,
		languageId: preview.customValue ? undefined : language?.id,
		subsetText: languages.length ? undefined : preview.subsetText,
	};
}
