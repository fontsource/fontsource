import { useObservable, useValue } from '@legendapp/state/react';
import { Stack } from '@mantine/core';
import { useState } from 'react';

import { CatalogToolbar } from '@/features/discovery/CatalogToolbar';
import { FontCardView } from '@/features/discovery/FontCard';
import {
	EmptyResults,
	getGridPreviewHeight,
	getRowClassName,
	LoadingRow,
	SearchFailure,
} from '@/features/discovery/Hits';
import { createSearchState } from '@/features/discovery/observables';
import { cardPreview, catalogPreview } from '@/features/discovery/preview';
import { cards, family } from './family';
import { Stores } from './Stores';

export function Discovery({
	layout = 'grid',
	status = 'ready',
}: {
	layout?: 'grid' | 'list';
	status?: 'ready' | 'loading' | 'empty' | 'failed';
}) {
	const state$ = useObservable({ ...createSearchState(), display: layout });
	const { display, size, preview } = useValue(state$);
	const sample = catalogPreview(preview, []);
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
				<CatalogToolbar query={query} onSearch={setQuery} state$={state$} />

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
								{...cardPreview(font, sample, family.languages)}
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
