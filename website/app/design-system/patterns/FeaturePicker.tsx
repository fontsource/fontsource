import type { ReactNode } from 'react';

import { SearchField } from '@/design-system/controls/SearchField';
import { Feedback } from '@/design-system/patterns/Feedback';
import {
	enabledByDefaultFeatureTags,
	getOpenTypeFeatureDescription,
	getOpenTypeFeatureName,
} from '@/utils/registry';
import { normalizeSearchValue } from '@/utils/search';
import { FeatureList } from './FeatureList';

const exclusivePairs = [
	['lnum', 'onum'],
	['pnum', 'tnum'],
	['subs', 'sups'],
];

export function FeaturePicker({
	action,
	tags,
	values,
	onChange,
	search,
	onSearch,
}: {
	action?: (tag: string) => ReactNode;
	tags: readonly string[];
	values: Record<string, boolean>;
	onChange: (values: Record<string, boolean>) => void;
	search: string;
	onSearch: (value: string) => void;
}) {
	const searchable = tags.length > 8;
	const query = searchable ? normalizeSearchValue(search) : '';
	const filtered = query
		? tags.filter((tag) =>
				normalizeSearchValue(
					`${getOpenTypeFeatureName(tag)} ${tag} ${getOpenTypeFeatureDescription(tag)}`,
				).includes(query),
			)
		: tags;
	const toggle = (tag: string, checked: boolean) => {
		const next = { ...values, [tag]: checked };
		if (checked) {
			const peer = exclusivePairs
				.find((pair) => pair.includes(tag))
				?.find((other) => other !== tag);
			if (peer && (tags.includes(peer) || values[peer])) {
				next[peer] = false;
			}
		}
		onChange(next);
	};
	return (
		<>
			{searchable && (
				<SearchField
					compact
					label="Search OpenType features"
					placeholder={`Search ${tags.length} features`}
					value={search}
					onChange={onSearch}
				/>
			)}
			{filtered.length ? (
				<FeatureList
					action={action}
					tags={filtered}
					isEnabled={(tag) =>
						values[tag] ?? enabledByDefaultFeatureTags.has(tag)
					}
					onChange={toggle}
				/>
			) : (
				<Feedback>No OpenType features match “{search}”.</Feedback>
			)}
		</>
	);
}
