import type { ListLanguagesResponse } from '@fontsource-utils/api';
import { observer, useValue } from '@legendapp/state/react';
import { Box, Group, VisuallyHidden } from '@mantine/core';
import {
	useWindowVirtualizer,
	type VirtualItem,
} from '@tanstack/react-virtual';
import type { BaseHit, InfiniteHitsCache } from 'instantsearch-core';
import { isEqual } from 'instantsearch-core/internal';
import {
	useEffect,
	useId,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from 'react';
import { useInfiniteHits, useInstantSearch } from 'react-instantsearch';

import { Skeleton } from '@/components/Skeleton';
import { Feedback } from '@/design-system/patterns/Feedback';
import { useCollectionsStore } from '@/features/collections/CollectionsProvider';
import type { FontPreview } from '@/utils/font-summary';
import type { FontMatch } from '@/utils/search';
import { FontCard } from './FontCard';
import { FontRecommendations } from './FontRecommendations';
import classes from './Hits.module.css';
import type { SearchState } from './observables';
import { cardPreview, catalogPreview, selectedLanguages } from './preview';
import { Sort } from './Sort';

interface AlgoliaMetadata extends BaseHit, FontMatch {
	defSubset: string;
	preview?: FontPreview;
	variable: boolean;
}

interface HitComponentProps {
	preview: ReturnType<typeof catalogPreview>;
	languages: ListLanguagesResponse;
	state$: SearchState;
	hit: AlgoliaMetadata;
	eagerStylesheet?: boolean;
}

interface InfiniteHitsProps {
	languages: ListLanguagesResponse;
	state$: SearchState;
}

const hitsPerVirtualRow = 12;
const eagerStylesheetCount = 4;
const rowGap = 16;
const loadingPlaceholderKeys = [0, 1, 2, 3];
// Keep loaded pages across route changes, but not across SSR requests or reloads.
let cachedHits:
	| Parameters<InfiniteHitsCache<AlgoliaMetadata>['write']>[0]
	| null = null;
const hitsCache: InfiniteHitsCache<AlgoliaMetadata> = {
	read({ state: { page: _page, ...state } }) {
		if (typeof window === 'undefined') {
			return null;
		}
		return cachedHits && isEqual(cachedHits.state, state)
			? cachedHits.hits
			: null;
	},
	write({ state: { page: _page, ...state }, hits }) {
		if (typeof window !== 'undefined') {
			cachedHits = { state, hits };
		}
	},
};
let cachedMeasurements: { key: string; rows: VirtualItem[] } | undefined;

const subscribeToViewport = (onChange: () => void) => {
	window.addEventListener('resize', onChange);
	return () => window.removeEventListener('resize', onChange);
};
type Display = 'grid' | 'list';
interface LoadingPlaceholderProps {
	display: Display;
	previewHeight: number;
}

export const getGridPreviewHeight = (size: number) =>
	Math.ceil(size * 1.55 * 3);

export const getRowClassName = (display: Display) =>
	display === 'list'
		? `${classes['result-row']} ${classes['list-mode']}`
		: classes['result-row'];

interface EmptyResultsProps {
	collection?: { kind: string; name: string; fontIds: readonly string[] };
	hasQuery: boolean;
	hasActiveFilters: boolean;
}

function getNoResultsMessage({
	collection,
	hasQuery,
	hasActiveFilters,
}: EmptyResultsProps) {
	if (collection?.fontIds.length === 0) {
		return collection.kind === 'favorites'
			? 'No favorites yet. Select the heart on a font to save it here.'
			: 'This collection is empty. Choose All fonts to find fonts to add.';
	}
	const message = collection
		? `No matching fonts in ${collection.name}.`
		: 'No matching fonts.';
	if (hasQuery && hasActiveFilters) {
		return `${message} Try another search or remove a filter.`;
	}
	if (hasQuery) {
		return `${message} Try another search.`;
	}
	if (hasActiveFilters) {
		return collection
			? `${message} Try removing a filter.`
			: 'No fonts match these filters. Try removing one.';
	}
	return collection
		? `No fonts in ${collection.name} are available right now.`
		: 'No fonts are available right now.';
}

const HitComponent = observer(
	({ eagerStylesheet, hit, state$, preview, languages }: HitComponentProps) => {
		const display = useValue(state$.display);
		const size = useValue(state$.size);

		const font = {
			...hit.preview,
			id: hit.objectID,
			family: hit.family,
			displayName: hit.displayName,
			defSubset: hit.defSubset,
			category: hit.category,
			variable: hit.variable,
		};

		return (
			<FontCard
				font={font}
				recommendation={hit.recommendation}
				{...cardPreview(font, preview, languages)}
				layout={display}
				languages={languages}
				previewLanguage={preview.language}
				previewHeight={
					hit.recommendation ? undefined : getGridPreviewHeight(size)
				}
				size={size}
				eagerStylesheet={eagerStylesheet}
			/>
		);
	},
);

const HitPlaceholder = ({
	display,
	previewHeight,
}: LoadingPlaceholderProps) => (
	<Box
		className={`${classes.wrapper} ${classes.placeholder}`}
		data-layout={display}
		aria-hidden="true"
	>
		<Skeleton name="search-hit-preview" loading>
			<div
				className={classes['placeholder-preview']}
				style={{ height: display === 'grid' ? previewHeight : 42 }}
			>
				Loading font preview
			</div>
		</Skeleton>
		<Group className={classes['text-group']}>
			<Skeleton name="font-preview-row" loading>
				<div className={classes['placeholder-metadata']}>
					Loading font metadata
				</div>
			</Skeleton>
		</Group>
	</Box>
);

export const LoadingRow = ({
	display,
	previewHeight,
}: LoadingPlaceholderProps) => (
	<div className={getRowClassName(display)} aria-hidden="true">
		{loadingPlaceholderKeys.map((key) => (
			<HitPlaceholder
				key={key}
				display={display}
				previewHeight={previewHeight}
			/>
		))}
	</div>
);

export const SearchFailure = ({ refresh }: { refresh: () => void }) => (
	<Feedback role="alert" title="Font results could not load." retry={refresh}>
		We could not reach the font search service. Check your connection, then try
		again.
	</Feedback>
);

export const EmptyResults = (props: EmptyResultsProps) => (
	<Feedback>{getNoResultsMessage(props)}</Feedback>
);
const InfiniteHits = observer((props: InfiniteHitsProps) => {
	const { state$, languages } = props;
	const collectionsStore = useCollectionsStore();
	const collectionId = useValue(state$.collectionId);
	const collections = useValue(collectionsStore.getCollections);
	const collection = collections.find((item) => item.id === collectionId);
	const display = state$.display.get();
	const loadingStatusId = useId();
	const resultsRootRef = useRef<HTMLDivElement | null>(null);
	// Match SSR during hydration, but virtualize immediately on client navigation.
	const viewportWidth = useSyncExternalStore(
		subscribeToViewport,
		() => window.innerWidth,
		() => 0,
	);
	const mounted = viewportWidth > 0;
	const [scrollMargin, setScrollMargin] = useState(0);
	const columns =
		display === 'list'
			? 1
			: viewportWidth >= 1408
				? 4
				: viewportWidth >= 992
					? 3
					: viewportWidth >= 768
						? 2
						: 1;

	// Infinite Scrolling
	const { indexUiState, refresh, results, status } = useInstantSearch({
		catchError: true,
	});
	const [requestedResults, setRequestedResults] = useState<
		typeof results | null
	>(null);
	const isLoadingMore = requestedResults === results && status !== 'error';
	const { items, isLastPage, showMore } = useInfiniteHits<AlgoliaMetadata>({
		cache: hitsCache,
	});
	const isSearchLoading = status === 'loading' || status === 'stalled';
	const size = state$.size.get();
	const gridPreviewHeight = getGridPreviewHeight(size);
	const preview = catalogPreview(
		state$.preview.get(),
		selectedLanguages(languages, indexUiState.refinementList?.languageIds),
	);
	const previewValue = preview.text ?? preview.subsetText ?? '';
	const searchKey = JSON.stringify({
		collectionId,
		menu: indexUiState.menu ?? {},
		query: indexUiState.query ?? '',
		refinementList: indexUiState.refinementList ?? {},
		sortBy: indexUiState.sortBy ?? '',
		toggle: indexUiState.toggle ?? {},
	});
	const hasQuery = Boolean(indexUiState.query?.trim());
	const hasActiveFilters =
		Object.values(indexUiState.menu ?? {}).some(Boolean) ||
		Object.values(indexUiState.refinementList ?? {}).some(
			(values) => values.length > 0,
		) ||
		Object.values(indexUiState.toggle ?? {}).some(Boolean);
	// Twelve fills complete rows at every supported grid width: 1, 2, 3, and 4 columns.
	const rows = useMemo(
		() =>
			Array.from(
				{ length: Math.ceil(items.length / hitsPerVirtualRow) },
				(_, index) =>
					items.slice(
						index * hitsPerVirtualRow,
						(index + 1) * hitsPerVirtualRow,
					),
			),
		[items],
	);
	const showLoadingRow = !isLastPage && items.length > 0 && status !== 'error';
	const virtualRowCount = rows.length + (showLoadingRow ? 1 : 0);
	const measurementKey = `${searchKey}:${display}:${viewportWidth}:${size}:${previewValue}`;
	const previousMeasurementKey = useRef(measurementKey);
	const rowVirtualizer = useWindowVirtualizer<HTMLDivElement>({
		count: mounted ? virtualRowCount : 0,
		enabled: mounted,
		estimateSize: (index) => {
			const itemCount =
				index === rows.length
					? loadingPlaceholderKeys.length
					: hitsPerVirtualRow;
			const visualRows = Math.ceil(itemCount / columns);
			const cardHeight = display === 'list' ? 150 : columns === 1 ? 260 : 332;
			return visualRows * cardHeight + Math.max(visualRows - 1, 0) * rowGap;
		},
		gap: rowGap,
		getItemKey: (index) => rows[index]?.[0]?.objectID ?? 'loading-row',
		overscan: 2,
		scrollMargin,
		useAnimationFrameWithResizeObserver: true,
		// Restore measured row sizes before Back navigation restores the scroll position.
		initialMeasurementsCache:
			cachedMeasurements?.key === measurementKey
				? cachedMeasurements.rows
				: undefined,
	});
	const virtualRows = rowVirtualizer.getVirtualItems();
	const lastVirtualIndex = virtualRows[virtualRows.length - 1]?.index ?? -1;

	// biome-ignore lint/correctness/useExhaustiveDependencies: viewport changes can move the results below responsive controls.
	useLayoutEffect(() => {
		if (!mounted || !resultsRootRef.current) {
			return;
		}

		const nextScrollMargin = Math.round(
			resultsRootRef.current.getBoundingClientRect().top + window.scrollY,
		);
		setScrollMargin((current) =>
			current === nextScrollMargin ? current : nextScrollMargin,
		);
	}, [mounted, viewportWidth]);

	useLayoutEffect(() => {
		if (!mounted) {
			return;
		}
		if (previousMeasurementKey.current !== measurementKey) {
			rowVirtualizer.measure();
		}
		previousMeasurementKey.current = measurementKey;
		return () => {
			cachedMeasurements = {
				key: measurementKey,
				rows: rowVirtualizer.takeSnapshot(),
			};
		};
	}, [measurementKey, mounted, rowVirtualizer]);

	useEffect(() => {
		if (
			!mounted ||
			lastVirtualIndex < rows.length - 1 ||
			isLastPage ||
			status !== 'idle' ||
			isLoadingMore
		) {
			return;
		}

		// Prefetch into the overscan buffer so fast scrolling stays ahead of the network.
		setRequestedResults(results);
		showMore();
	}, [
		mounted,
		isLastPage,
		isLoadingMore,
		lastVirtualIndex,
		rows.length,
		showMore,
		results,
		status,
	]);

	const searchError = status === 'error' && <SearchFailure refresh={refresh} />;
	if (searchError && items.length === 0) {
		return searchError;
	}

	// The `__isArtificial` flag makes sure to not display the No Results message
	// when no hits have been returned yet.
	if (status !== 'error' && !results.__isArtificial && results.nbHits === 0) {
		return <EmptyResults {...{ collection, hasQuery, hasActiveFilters }} />;
	}

	// Keep the introduction and recommendations inside the measured first row.
	function renderRow(row: typeof items, rowIndex: number) {
		const recommendation = rowIndex === 0 ? row[0]?.recommendation : undefined;
		const cards = row.map((hit, index) => (
			<HitComponent
				preview={preview}
				languages={languages}
				key={hit.objectID}
				state$={state$}
				hit={hit}
				eagerStylesheet={rowIndex === 0 && index < eagerStylesheetCount}
			/>
		));
		const count = recommendation
			? row.filter((hit) => hit.recommendation).length
			: 0;
		return (
			<>
				{recommendation && (
					<>
						<FontRecommendations
							recommendation={recommendation}
							count={count}
							layout={display}
							previewText={preview.text}
							previewLanguage={preview.language}
						>
							{cards.slice(0, count)}
						</FontRecommendations>
						{items.length > count && (
							<h2 className={classes.otherResults}>Other results</h2>
						)}
					</>
				)}
				{count < cards.length && (
					<div
						className={
							mounted ? getRowClassName(display) : classes['initial-results']
						}
						data-layout={display}
					>
						{count ? cards.slice(count) : cards}
					</div>
				)}
			</>
		);
	}

	return (
		<div id="hits">
			<Sort state$={state$} count={results.nbHits} />
			{isLoadingMore && (
				<VisuallyHidden id={loadingStatusId} role="status">
					Loading more font families
				</VisuallyHidden>
			)}
			<div
				ref={resultsRootRef}
				aria-busy={isSearchLoading || isLoadingMore}
				aria-describedby={isLoadingMore ? loadingStatusId : undefined}
			>
				{mounted ? (
					<div
						className={classes['virtual-list']}
						style={{ height: rowVirtualizer.getTotalSize() }}
					>
						{virtualRows.map((virtualRow) => {
							const row = rows[virtualRow.index];
							return (
								<div
									key={virtualRow.key}
									data-index={virtualRow.index}
									ref={rowVirtualizer.measureElement}
									className={classes['virtual-row']}
									style={{
										transform: `translateY(${virtualRow.start - scrollMargin}px)`,
									}}
								>
									{row ? (
										renderRow(row, virtualRow.index)
									) : (
										<LoadingRow
											display={display}
											previewHeight={gridPreviewHeight}
										/>
									)}
								</div>
							);
						})}
					</div>
				) : (
					renderRow(items, 0)
				)}
			</div>
			{searchError}
		</div>
	);
});

export { InfiniteHits };
