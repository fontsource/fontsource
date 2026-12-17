import { useObservable, useValue } from '@legendapp/state/react';
import { SimpleGrid, Stack } from '@mantine/core';
import { useState } from 'react';

import { FontCardView } from '@/features/discovery/FontCard';
import {
	EmptyResults,
	getGridPreviewHeight,
	getRowClassName,
	LoadingRow,
	SearchFailure,
} from '@/features/discovery/Hits';
import { createSearchState } from '@/features/discovery/observables';
import { PreviewSelector } from '@/features/discovery/PreviewTextInput';
import { SearchBar } from '@/features/discovery/SearchTextInput';
import { SizeSlider } from '@/features/discovery/SizeSlider';
import { metadata } from './family';
import { Stores } from './Stores';

export const cards = [
	{ ...metadata, fontFamily: 'IBM Plex Sans Variable' },
	{
		...metadata,
		id: 'source-code-pro',
		family: 'Source Code Pro',
		fontFamily: 'Source Code Pro Variable',
	},
];
export function Discovery({
	layout = 'grid',
	status = 'ready',
}: {
	layout?: 'grid' | 'list';
	status?: 'ready' | 'loading' | 'empty' | 'failed';
}) {
	const state$ = useObservable({ ...createSearchState(), display: layout });
	const { display, size, preview } = useValue(state$);
	const [failed, setFailed] = useState(status === 'failed');
	const [query, setQuery] = useState(
		status === 'empty' ? 'No such family' : '',
	);
	const items = cards.filter((card) =>
		card.family.toLowerCase().includes(query.toLowerCase()),
	);
	return (
		<Stores>
			<Stack>
				<SearchBar query={query} onSearch={setQuery} />
				<SimpleGrid cols={{ base: 1, md: 2 }}>
					<PreviewSelector state$={state$} />
					<SizeSlider state$={state$} />
				</SimpleGrid>

				{status === 'loading' ? (
					<LoadingRow
						display={display}
						previewHeight={getGridPreviewHeight(size)}
					/>
				) : failed ? (
					<SearchFailure refresh={() => setFailed(false)} />
				) : !items.length ? (
					<EmptyResults hasQuery hasActiveFilters={false} />
				) : (
					<div className={getRowClassName(display)}>
						{items.map((font) => (
							<FontCardView
								key={font.id}
								font={font}
								layout={display}
								fontFamily={font.fontFamily}
								previewText={
									preview.customValue ||
									preview.presetValue ||
									'The quick brown fox jumps over the lazy dog.'
								}
								previewStatus="ready"
								size={size}
								previewHeight={getGridPreviewHeight(size)}
							/>
						))}
					</div>
				)}
			</Stack>
		</Stores>
	);
}
