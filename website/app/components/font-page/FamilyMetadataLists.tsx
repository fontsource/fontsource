import type {
	GetVariableFontResponse,
	ListRegistryAxesResponse,
} from '@fontsource-utils/api';

import { getAxisLabel } from '@/utils/font-labels';
import {
	getOpenTypeFeatureDescription,
	getOpenTypeFeatureName,
} from '@/utils/registry';
import { SearchableMetadataList } from './SearchableMetadataList';
import listClasses from './SearchableMetadataList.module.css';

const summarizeDescription = (value?: string) => {
	const description = value?.trim();
	if (!description) {
		return;
	}
	const firstParagraph =
		description.split(/\n\s*\n/u).find(Boolean) ?? description;
	return (
		firstParagraph.match(/^.*?[.!?](?:\s|$)/su)?.[0].trim() ?? firstParagraph
	);
};

export const SearchableFeatureList = ({
	familyId,
	featureTags,
}: {
	familyId: string;
	featureTags: string[];
}) => {
	const features = featureTags.map((tag) => ({
		tag,
		name: getOpenTypeFeatureName(tag),
		description: getOpenTypeFeatureDescription(tag),
	}));

	return (
		<SearchableMetadataList
			emptyLabel="No OpenType features match"
			getKey={(feature) => feature.tag}
			getSearchText={({ name, tag, description }) =>
				`${name} ${tag} ${description ?? ''}`
			}
			itemName={{ singular: 'feature', plural: 'features' }}
			items={features}
			listClassName={listClasses.featureList}
			listId={`feature-list-${familyId}`}
			renderItem={({ name, tag, description }) => (
				<>
					<strong>{name}</strong>
					{description && (
						<span className={listClasses.itemDescription}>{description}</span>
					)}
					<code className={listClasses.itemTag}>{tag}</code>
				</>
			)}
			searchId={`feature-search-${familyId}`}
			searchLabel="Search OpenType features"
			searchThreshold={8}
		/>
	);
};

export const SearchableAxisList = ({
	familyId,
	axes,
	axisRegistry,
}: {
	familyId: string;
	axes: [string, GetVariableFontResponse['axes'][string]][];
	axisRegistry: ListRegistryAxesResponse;
}) => {
	const axisItems = axes.map(([tag, range]) => {
		const definition = axisRegistry[tag];
		return {
			tag,
			range,
			name: definition?.name ?? getAxisLabel(tag),
			description: summarizeDescription(definition?.description),
		};
	});

	return (
		<SearchableMetadataList
			emptyLabel="No variable axes match"
			getKey={(axis) => axis.tag}
			getSearchText={({ tag, name, description }) =>
				`${name} ${tag} ${description ?? ''}`
			}
			itemName={{ singular: 'axis', plural: 'axes' }}
			items={axisItems}
			listClassName={listClasses.axisList}
			listId={`axis-list-${familyId}`}
			renderItem={({ tag, range, name, description }) => (
				<>
					<strong>{name}</strong>
					{description && (
						<span className={listClasses.itemDescription}>{description}</span>
					)}
					<span className={listClasses.itemMeta}>
						<code>{tag}</code> · {range.min}–{range.max} · default{' '}
						{range.default}
					</span>
				</>
			)}
			searchId={`axis-search-${familyId}`}
			searchLabel="Search variable font axes"
			searchThreshold={6}
		/>
	);
};
