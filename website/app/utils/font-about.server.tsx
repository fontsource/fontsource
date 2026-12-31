import type {
	GetSourceCapabilitiesResponse,
	GetTaxonomyResponse,
	ListLanguagesResponse,
} from '@fontsource-utils/api';
import { renderToStaticMarkup } from 'react-dom/server';

import { RegistryMarkdown } from '@/components/font-page/RegistryMarkdown';
import { formatFontLabel, tagLabel } from './font-labels';
import type { FontPageMetadata } from './font-package';
import { getFontDisplayName } from './font-summary';
import { getFamilySubsetText } from './language/catalog-text';
import { getSupportedRegistryPreviewText } from './language/language';
import {
	getCharacterCoverage,
	getOpenTypeTags,
	getRegistryContent,
	isRegistryTextSupported,
	type RegistryFamily,
} from './registry';

// Render once, with raw HTML disabled, instead of sending the Markdown parser.
const prose = (value: string) => ({
	__html: renderToStaticMarkup(<RegistryMarkdown value={value} />),
});

export function aboutContent({
	metadata,
	registry,
	languages,
	taxonomy,
	capabilities,
}: {
	metadata: FontPageMetadata;
	registry: RegistryFamily;
	languages: ListLanguagesResponse;
	taxonomy: GetTaxonomyResponse;
	capabilities: GetSourceCapabilitiesResponse;
}) {
	const displayName = getFontDisplayName(metadata, registry);
	const content = getRegistryContent(registry);
	const description = content?.description?.trim();
	const article = content?.article?.trim();
	const introduction =
		description ??
		article ??
		`${displayName} is an open-source ${formatFontLabel(metadata.category).toLowerCase()} family distributed by Fontsource.`;
	const story =
		description && article && article !== description
			? article.startsWith(description)
				? article.slice(description.length).trim()
				: article
			: '';

	const useFamilyName =
		!registry.sampleText &&
		!registry.symbols &&
		(!registry.primaryScript || registry.primaryScript === 'Latn') &&
		isRegistryTextSupported(displayName, getCharacterCoverage(capabilities));
	const specimenText = useFamilyName
		? displayName
		: getSupportedRegistryPreviewText(
				{
					...registry,
					...metadata,
					subsetText: getFamilySubsetText(registry, metadata.defSubset),
				},
				'short',
				languages,
				capabilities,
			);
	const weightSpecimenText = useFamilyName
		? displayName
		: specimenText.split(/\s+/u)[0];

	return {
		introduction: prose(introduction),
		story: story ? prose(story) : undefined,
		specimenText,
		weightSpecimenText,
		featureTags: getOpenTypeTags(capabilities),
		classifications: registry.classifications.map((id) => ({
			id,
			label: taxonomy.classifications[id]?.label,
		})),
		tags: registry.tags.map((id) => ({ id, label: tagLabel(taxonomy, id) })),
		languages: languages
			.map(({ id, script, name, preferredName, autonym }) => ({
				id,
				script,
				name,
				preferredName,
				autonym,
			}))
			.sort((a, b) =>
				(a.preferredName ?? a.name).localeCompare(
					b.preferredName ?? b.name,
					'en',
				),
			),
	};
}
