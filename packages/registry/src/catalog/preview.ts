import type { Family, LanguageCatalog } from '@fontsource-utils/formats/family';

// Match the catalog's language order, not the provider's membership order.
export function previewLanguage(
	family: Pick<
		Family,
		| 'languages'
		| 'primaryScript'
		| 'primaryLanguage'
		| 'sampleText'
		| 'previewSubset'
	>,
	languages: LanguageCatalog,
) {
	if (family.sampleText || family.previewSubset) {
		return;
	}
	const { primaryLanguage, primaryScript } = family;
	if (primaryLanguage && languages[primaryLanguage]?.sampleText) {
		return primaryLanguage;
	}
	if (!primaryScript || primaryScript === 'Latn') {
		return;
	}

	const hasScriptSample = (id: string) => {
		const language = languages[id];
		return language?.script === primaryScript && Boolean(language.sampleText);
	};
	if (family.languages.length) {
		const preferred = new Intl.Locale(`und-${primaryScript}`).maximize()
			.language;
		const candidates = family.languages.filter(hasScriptSample);
		return (
			candidates.find((id) => id === `${preferred}_${primaryScript}`) ??
			candidates.sort()[0]
		);
	}

	// Without membership, only an unambiguous sample is safe.
	const candidates = Object.keys(languages).filter(hasScriptSample);
	return candidates.length === 1 ? candidates[0] : undefined;
}
