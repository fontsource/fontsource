import type {
	GetRegistryTaxonomyResponse,
	ListRegistryLanguagesResponse,
} from '@fontsource-utils/api';
import {
	useInstantSearch,
	useMenu,
	useRefinementList,
} from 'react-instantsearch';

import { DropdownList } from '@/components/Dropdown';
import { LanguagePicker } from '@/components/LanguagePicker';
import { subsetToLanguage } from '@/utils/language/subsets';

export interface SearchFacets {
	languages: ListRegistryLanguagesResponse;
	taxonomy: GetRegistryTaxonomyResponse;
}

const selectionLabel = (labels: string[], fallback: string) =>
	labels.length > 1
		? `${labels[0]} + ${labels.length - 1}`
		: (labels[0] ?? fallback);

const LanguagesDropdown = ({ languages }: Pick<SearchFacets, 'languages'>) => {
	const { indexUiState } = useInstantSearch();
	const { refine } = useRefinementList({
		attribute: 'languageIds',
		operator: 'and',
	});
	// Keep published subset links as subset filters, rather than guessing a language.
	const legacy = useRefinementList({
		attribute: 'subsets',
		operator: 'and',
	});
	const selected = indexUiState.refinementList?.languageIds ?? [];
	const subsets = indexUiState.refinementList?.subsets ?? [];
	const legacyItems = subsets.map((subset) => ({
		value: `subset:${subset}`,
		label: `${subsetToLanguage(subset)} (subset)`,
		isRefined: true,
	}));
	return (
		<LanguagePicker
			languages={languages}
			selected={selected}
			subsets={legacyItems}
			refine={(value) =>
				value.startsWith('subset:')
					? legacy.refine(value.slice(7))
					: refine(value)
			}
		/>
	);
};

const CategoriesDropdown = ({ taxonomy }: Pick<SearchFacets, 'taxonomy'>) => {
	const { indexUiState } = useInstantSearch();
	const legacy = useMenu({ attribute: 'category' });
	const { items, refine } = useRefinementList({
		attribute: 'classifications',
		operator: 'or',
		limit: 20,
	});
	const labels: Record<string, { label: string }> = taxonomy.classifications;
	const categories: {
		value: string;
		label: string;
		isRefined: boolean;
		count?: number;
	}[] = items.map((item) => ({
		...item,
		label: labels[item.value]?.label ?? item.value,
	}));
	const legacyCategory = indexUiState.menu?.category;
	if (legacyCategory) {
		categories.unshift({
			value: `category:${legacyCategory}`,
			label: `${legacyCategory} (legacy category)`,
			isRefined: true,
		});
	}
	return (
		<DropdownList
			label={selectionLabel(
				categories.filter((item) => item.isRefined).map((item) => item.label),
				'All categories',
			)}
			w="100%"
			dropdownWidth="target"
			ariaLabel="Categories"
			items={categories}
			refine={(value) =>
				value.startsWith('category:')
					? legacy.refine(value.slice(9))
					: refine(value)
			}
		/>
	);
};

export { CategoriesDropdown, LanguagesDropdown };
