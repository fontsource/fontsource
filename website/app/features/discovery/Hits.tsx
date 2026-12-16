import type { ListRegistryLanguagesResponse } from '@fontsource-utils/api';
import { observer, useValue } from '@legendapp/state/react';
import { Box, Button, Group, Stack, Text, VisuallyHidden } from '@mantine/core';
import {
	useWindowVirtualizer,
	type VirtualItem,
} from '@tanstack/react-virtual';
import type { BaseHit } from 'instantsearch.js';
import type { InfiniteHitsCache } from 'instantsearch.js/es/connectors/infinite-hits/connectInfiniteHits';
import { isEqual } from 'instantsearch.js/es/lib/utils/isEqual';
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
import { useCollectionsStore } from '@/features/collections/CollectionsProvider';
import type { FontPreview } from '@/utils/font-summary';
import {
	getPreviewText,
	getRecommendedPreviewText,
} from '@/utils/language/language';
import { previewText } from '@/utils/preview-text';
import { FontCard } from './FontCard';
import classes from './Hits.module.css';
import type { SearchState } from './observables';
import { Sort } from './Sort';

interface AlgoliaMetadata extends BaseHit {
	objectID: string;
	family: string;
	defSubset: string;
	preview?: FontPreview;
	category: string;
	variable: boolean;
}

interface HitComponentProps {
	languageSample?: string;
	languages: ListRegistryLanguagesResponse;
	previewLanguageId?: string;
	state$: SearchState;
	hit: AlgoliaMetadata;
	eagerStylesheet?: boolean;
}

interface InfiniteHitsProps {
	languages: ListRegistryLanguagesResponse;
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
	({
		eagerStylesheet,
		hit,
		state$,
		languageSample,
		languages,
		previewLanguageId,
	}: HitComponentProps) => {
		const display = useValue(state$.display);
		const size = useValue(state$.size);

		// Latin presets may not render in other scripts or in symbol fonts.
		const needsFontSample =
			hit.defSubset !== 'latin' ||
			hit.category === 'icons' ||
			hit.category === 'other';

		const font = {
			...hit.preview,
			id: hit.objectID,
			family: hit.family,
			defSubset: hit.defSubset,
			category: hit.category,
			variable: hit.variable,
		};

		const customText = useValue(state$.preview.customValue);
		const preset = useValue(state$.preview.presetValue);
		const usesRecommended = Boolean(
			font.sampleText ||
				font.previewSubset ||
				font.primaryLanguage ||
				needsFontSample,
		);

		const chosenPreset =
			!usesRecommended && preset !== previewText.search.default.value
				? preset
				: undefined;
		const selectedPreviewText = customText || (languageSample ?? chosenPreset);
		const currentPreview =
			selectedPreviewText ??
			(usesRecommended
				? getRecommendedPreviewText(font, 'short', languages)
				: preset);

		return (
			<FontCard
				font={font}
				selectedPreviewText={selectedPreviewText}
				layout={display}
				preview={currentPreview}
				languages={languages}
				previewLanguageId={previewLanguageId}
				previewHeight={getGridPreviewHeight(size)}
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
	<Box px={4} py={24} role="alert">
		<Stack align="flex-start" gap="xs">
			<Text fw={600}>Font results could not load.</Text>
			<Text c="dimmed">
				We could not reach the font search service. Check your connection, then
				try again.
			</Text>
			<Button onClick={() => refresh()} size="sm">
				Try again
			</Button>
		</Stack>
	</Box>
);

export const EmptyResults = (props: EmptyResultsProps) => (
	<Box>
		<Text aria-atomic="true" role="status">
			{getNoResultsMessage(props)}
		</Text>
	</Box>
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
	const previewValue =
		state$.preview.customValue.get() || state$.preview.presetValue.get();
	const searchKey = JSON.stringify({
		collectionId,
		menu: indexUiState.menu ?? {},
		query: indexUiState.query ?? '',
		refinementList: indexUiState.refinementList ?? {},
		sortBy: indexUiState.sortBy ?? '',
		toggle: indexUiState.toggle ?? {},
	});
	const selectedLanguage = languages.find(
		(language) => language.id === indexUiState.refinementList?.languageIds?.[0],
	);
	const languageSample =
		selectedLanguage?.sampleText?.short || selectedLanguage?.sampleText?.long;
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

	useEffect(() => {
		const unsubscribe = state$.language.onChange((e) => {
			// Keep the preset current while custom text is active so clearing it
			// immediately restores the selected language preview.
			state$.preview.presetValue.set(getPreviewText(e.value));
		});

		return unsubscribe;
	}, [state$.preview, state$.language]);

	const searchError = status === 'error' && <SearchFailure refresh={refresh} />;
	if (searchError && items.length === 0) {
		return searchError;
	}

	// The `__isArtificial` flag makes sure to not display the No Results message
	// when no hits have been returned yet.
	if (status !== 'error' && !results.__isArtificial && results.nbHits === 0) {
		return <EmptyResults {...{ collection, hasQuery, hasActiveFilters }} />;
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
										<div className={getRowClassName(display)}>
											{row.map((hit, hitIndex) => (
												<HitComponent
													languageSample={languageSample}
													languages={languages}
													previewLanguageId={selectedLanguage?.id}
													key={hit.objectID}
													state$={state$}
													hit={hit}
													eagerStylesheet={
														virtualRow.index === 0 &&
														hitIndex < eagerStylesheetCount
													}
												/>
											))}
										</div>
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
					<div className={classes['initial-results']} data-layout={display}>
						{items.map((hit, index) => (
							<HitComponent
								languageSample={languageSample}
								languages={languages}
								previewLanguageId={selectedLanguage?.id}
								key={hit.objectID}
								state$={state$}
								hit={hit}
								eagerStylesheet={index < eagerStylesheetCount}
							/>
						))}
					</div>
				)}
			</div>
			{searchError}
		</div>
	);
});

export { InfiniteHits };
