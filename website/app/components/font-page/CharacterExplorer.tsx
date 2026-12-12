import { VisuallyHidden } from '@mantine/core';
import {
	useClipboard,
	useDebouncedValue,
	useElementSize,
	useMergedRef,
	useMounted,
	useSet,
} from '@mantine/hooks';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
	type CSSProperties,
	type KeyboardEvent,
	useDeferredValue,
	useMemo,
	useRef,
	useState,
} from 'react';

import { DropdownSimple } from '@/components/Dropdown';
import { IconCopy, IconSearch } from '@/components/icons';
import { SubsetAction } from '@/components/tools/SubsetAction';
import type { GetRegistryFamilySymbolsResponse } from '@/generated/api';
import { formatFontLabel } from '@/utils/font-labels';
import type { FontPageMetadata } from '@/utils/font-package';
import {
	getRegistrySourcePreviewCSS,
	registrySourcePreviewFamily,
} from '@/utils/font-preview';
import {
	type CharacterCoverage,
	createRegistryCodepointMatcher,
	formatCodepoint,
	getRegistryCharacterGroups,
	getRegistrySourcePreviewStyle,
	getUnicodeCharacter,
	type RegistryFamily,
	type RegistrySource,
	usesNameLigatures,
} from '@/utils/registry';
import { normalizeSearchValue } from '@/utils/search';
import {
	createSymbolSearch,
	getSymbolSearchKey,
	searchSymbolCatalog,
	symbolSearchSeparator,
} from '@/utils/symbol-search';
import classes from './CharacterExplorer.module.css';
import { FontSkeleton } from './FontSkeleton';
import { GlyphSpecimen } from './GlyphSpecimen';

interface CharacterExplorerProps {
	metadata: Pick<FontPageMetadata, 'id' | 'family'>;
	registry?: RegistryFamily;
	localFace?: string;
	onSubset?: (text: string) => void;
	symbols?: GetRegistryFamilySymbolsResponse;
	capabilities: CharacterCoverage;
	capabilitySource?: RegistrySource;
}

const glyphCellSize = 58;
const glyphGridInlineInset = 12;
const glyphGridScrollbarReserve = 12;
const glyphGridReservedInlineSpace =
	glyphGridInlineInset * 2 + glyphGridScrollbarReserve;
const initialGlyphRowCount = 8;
const maxSearchLength = 256;

const registryCharacterGroupLabels = [
	{ label: 'All', value: 'all' },
	{ label: 'Letters', value: 'letters' },
	{ label: 'Marks', value: 'marks' },
	{ label: 'Numbers', value: 'numbers' },
	{ label: 'Punctuation', value: 'punctuation' },
	{ label: 'Symbols', value: 'symbols' },
] as const;

const symbolCategoryLabels: Record<string, string> = {
	action: 'Actions',
	alert: 'Alerts',
	av: 'Audio & video',
	communication: 'Communication',
	content: 'Content',
	device: 'Devices',
	editor: 'Editing',
	file: 'Files',
	hardware: 'Hardware',
	home: 'Home',
	image: 'Images',
	maps: 'Maps',
	navigation: 'Navigation',
	notification: 'Notifications',
	places: 'Places',
	search: 'Search',
	social: 'Social',
	symbols: 'Symbols',
	toggle: 'Toggles',
};

const getSymbolCategoryValue = (category: string) => `category:${category}`;
const getSymbolCategoryLabel = (category: string) =>
	symbolCategoryLabels[category] ?? formatFontLabel(category);

const characterGroupNouns: Record<string, [singular: string, plural: string]> =
	{
		all: ['character', 'characters'],
		letters: ['letter', 'letters'],
		marks: ['mark', 'marks'],
		numbers: ['number', 'numbers'],
		punctuation: ['punctuation mark', 'punctuation marks'],
		symbols: ['symbol', 'symbols'],
	};

const getResultNoun = (
	group: string,
	count: number,
	isSymbolCatalog: boolean,
	isSearching: boolean,
) => {
	if (isSearching) {
		const noun = isSymbolCatalog ? 'symbol' : 'character';
		return `matching ${count === 1 ? noun : `${noun}s`}`;
	}

	const nouns = isSymbolCatalog
		? (['symbol', 'symbols'] as const)
		: (characterGroupNouns[group] ?? characterGroupNouns.all);
	const noun = nouns?.[count === 1 ? 0 : 1] ?? 'characters';
	return noun;
};

const getCodePoints = (characters: string) =>
	Array.from(characters, (character) =>
		formatCodepoint(character.codePointAt(0) ?? 0),
	).join(' ');

const isCombiningMark = (character: string) => /^\p{M}+$/u.test(character);

const getCharacterName = (character: string) =>
	isCombiningMark(character) ? 'Combining mark' : 'Character';

const getDisplayCharacter = (character?: string) =>
	character && isCombiningMark(character) ? `◌${character}` : character;

const getSymbolName = (value: string) =>
	value.split(symbolSearchSeparator, 1)[0] ?? value;
const getSymbolCodepoint = (value: string) => {
	const separatorIndex = value.lastIndexOf(symbolSearchSeparator);
	if (separatorIndex === -1) {
		return undefined;
	}
	const codepoint = Number(
		value.slice(separatorIndex + symbolSearchSeparator.length),
	);
	return getUnicodeCharacter(codepoint) ? codepoint : undefined;
};
const isSymbolKey = (value: string) => value.includes(symbolSearchSeparator);
const getSymbolDisplayValue = (value: string, useNameLigature: boolean) => {
	if (!isSymbolKey(value)) {
		return getDisplayCharacter(value) ?? value;
	}
	if (useNameLigature) {
		return getSymbolName(value);
	}
	const codepoint = getSymbolCodepoint(value);
	return codepoint === undefined
		? getSymbolName(value)
		: (getUnicodeCharacter(codepoint) ?? getSymbolName(value));
};

const emptyCharacterGroups = {
	all: [],
	letters: [],
	marks: [],
	numbers: [],
	punctuation: [],
	symbols: [],
} as const;

export const CharacterExplorer = ({
	metadata,
	registry,
	symbols,
	capabilities,
	capabilitySource,
	localFace,
	onSubset,
}: CharacterExplorerProps) => {
	const catalogExpected = Boolean(registry?.symbols);
	const hasNamedLigatures = registry ? usesNameLigatures(registry) : false;
	const [collecting, setCollecting] = useState(false);
	const picked = useSet<string>();
	const chosenText = Array.from(picked).join('');
	const [selected, setSelected] = useState('');
	function focusCharacter(character: string, button: HTMLButtonElement) {
		setSelected(character);
		// The mobile inspector above the grid can grow when a glyph gains focus.
		if (button.matches(':focus-visible')) {
			requestAnimationFrame(() => {
				if (document.activeElement === button) {
					button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
				}
			});
		}
	}
	function choose(character: string) {
		setSelected(character);
		if (!collecting) {
			return;
		}
		if (picked.has(character)) {
			picked.delete(character);
		} else {
			picked.add(character);
		}
	}
	const supportsCodepoint = useMemo(
		() => createRegistryCodepointMatcher(capabilities),
		[capabilities],
	);
	const mounted = useMounted();
	const catalog = useMemo(() => {
		const mappedSymbols = symbols?.filter((symbol) =>
			supportsCodepoint(symbol.codepoint),
		);
		if (!mappedSymbols?.length) {
			return;
		}

		const all: string[] = [];
		const groups: Record<string, string[]> = { all };
		const labels: { label: string; value: string }[] = [];
		for (const symbol of mappedSymbols) {
			const key = getSymbolSearchKey(symbol);
			all.push(key);
			for (const category of new Set(symbol.categories)) {
				const value = getSymbolCategoryValue(category);
				if (!groups[value]) {
					groups[value] = [];
					labels.push({ label: getSymbolCategoryLabel(category), value });
				}
				groups[value].push(key);
			}
		}
		labels.sort((a, b) => a.label.localeCompare(b.label));
		labels.unshift({ label: 'All categories', value: 'all' });
		return { groups, labels, search: createSymbolSearch(mappedSymbols) };
	}, [symbols, supportsCodepoint]);

	const hasCatalogEntries = Boolean(catalog);
	const symbolSearch = catalog?.search;
	// Unicode categories can differ across runtimes. Resolve after hydration.
	const characterGroups = useMemo(
		() =>
			mounted && !catalog
				? getRegistryCharacterGroups(capabilities)
				: undefined,
		[mounted, catalog, capabilities],
	);
	const explorerGroups: Record<string, readonly string[]> =
		catalog?.groups ?? characterGroups ?? emptyCharacterGroups;
	const groupLabels =
		catalog?.labels ??
		registryCharacterGroupLabels.filter(
			(item) => (explorerGroups[item.value]?.length ?? 0) > 0,
		);
	const defaultGroup = 'all';
	const [group, setGroup] = useState(defaultGroup);
	const activeGroup = groupLabels.some((item) => item.value === group)
		? group
		: defaultGroup;
	const [query, setQuery] = useState('');
	const catalogRef = useRef<HTMLDivElement>(null);
	const { ref: catalogSizeRef, width: catalogWidth } =
		useElementSize<HTMLDivElement>();
	const mergedCatalogRef = useMergedRef(catalogRef, catalogSizeRef);
	const characterClipboard = useClipboard({ timeout: 1500 });
	const codeClipboard = useClipboard({ timeout: 1500 });
	const sourceCSS = capabilitySource
		? getRegistrySourcePreviewCSS(capabilitySource)
		: undefined;
	const previewFamily = localFace ?? registrySourcePreviewFamily;
	const fontFamily = `"${previewFamily}", "Fallback Outline"`;
	const deferredQuery = useDeferredValue(query);
	const matchingCharacters = useMemo(() => {
		const normalized = normalizeSearchValue(deferredQuery);
		const activeCharacters = explorerGroups[activeGroup] ?? [];
		if (!normalized) {
			return activeCharacters;
		}
		if (symbolSearch) {
			const matches = searchSymbolCatalog(symbolSearch, deferredQuery);
			if (activeGroup === 'all') {
				return matches;
			}
			// Filter the ranked results, not the category, to preserve search order.
			const categoryKeys = new Set(activeCharacters);
			return matches.filter((entry) => categoryKeys.has(entry));
		}

		return activeCharacters.filter(
			(character) =>
				normalizeSearchValue(
					getDisplayCharacter(character) ?? character,
				).includes(normalized) ||
				getCodePoints(character).toLowerCase().includes(normalized),
		);
	}, [deferredQuery, explorerGroups, activeGroup, symbolSearch]);
	const columnCount = Math.max(
		1,
		Math.floor(
			Math.max(catalogWidth - glyphGridReservedInlineSpace, glyphCellSize) /
				glyphCellSize,
		),
	);
	const characterRows = useMemo(
		() =>
			Array.from(
				{ length: Math.ceil(matchingCharacters.length / columnCount) },
				(_, index) =>
					matchingCharacters.slice(
						index * columnCount,
						(index + 1) * columnCount,
					),
			),
		[matchingCharacters, columnCount],
	);
	const rowVirtualizer = useVirtualizer({
		count: mounted ? characterRows.length : 0,
		getScrollElement: () => catalogRef.current,
		estimateSize: () => glyphCellSize,
		getItemKey: (index) => characterRows[index]?.[0] ?? index,
		overscan: 5,
	});
	const virtualRows = rowVirtualizer.getVirtualItems();
	const renderedRows = mounted
		? virtualRows
		: characterRows.slice(0, initialGlyphRowCount).map((_, index) => ({
				index,
				key: index,
				start: index * glyphCellSize,
				size: glyphCellSize,
			}));
	const virtualGridHeight = mounted
		? rowVirtualizer.getTotalSize()
		: renderedRows.length * glyphCellSize;
	const activeIndex = matchingCharacters.indexOf(selected);
	const activeCharacter = matchingCharacters[activeIndex];
	// Overscan rows are mounted but offscreen. Tabbing to one would move
	// the list away from the glyphs the user just scrolled to.
	const top = rowVirtualizer.scrollOffset ?? 0;
	const bottom = top + (rowVirtualizer.scrollRect?.height ?? glyphCellSize);
	const activeRow = Math.floor(activeIndex / columnCount);
	const focusableCharacter =
		activeRow * glyphCellSize >= top &&
		(activeRow + 1) * glyphCellSize <= bottom
			? activeCharacter
			: characterRows[Math.ceil(top / glyphCellSize)]?.[0];
	const resultNoun = getResultNoun(
		activeGroup,
		matchingCharacters.length,
		hasCatalogEntries,
		Boolean(deferredQuery),
	);
	const resultSummary =
		matchingCharacters.length === 0
			? deferredQuery
				? `No matching ${hasCatalogEntries ? 'symbols' : 'characters'}`
				: `No mapped ${hasCatalogEntries ? 'symbols' : 'characters'}`
			: `${matchingCharacters.length.toLocaleString('en')} ${resultNoun}`;
	const [announcedResultSummary] = useDebouncedValue(resultSummary, 250);
	const activeIsCatalogEntry = activeCharacter
		? isSymbolKey(activeCharacter)
		: false;
	const activeSymbolCodepoint = getSymbolCodepoint(activeCharacter ?? '');
	const activeSymbolName = activeIsCatalogEntry
		? getSymbolName(activeCharacter ?? '')
		: undefined;
	const markPreviewBase = explorerGroups.letters?.[0] ?? '\u00a0';
	const activeIsCombiningMark = activeCharacter
		? isCombiningMark(activeCharacter)
		: false;
	const getPreviewCharacter = (character: string) =>
		isCombiningMark(character)
			? `${markPreviewBase}${character}`
			: getSymbolDisplayValue(character, hasNamedLigatures);
	const selectedName = activeSymbolName
		? formatFontLabel(activeSymbolName)
		: activeIsCombiningMark
			? 'Combining mark'
			: 'Character';
	const selectedUnicode =
		activeSymbolCodepoint === undefined
			? getCodePoints(activeCharacter ?? '')
			: formatCodepoint(activeSymbolCodepoint);
	const selectedCodePoint =
		hasNamedLigatures && activeSymbolName
			? `${selectedUnicode} · Name ligature: ${activeSymbolName}`
			: selectedUnicode;
	const sourcePreviewStyle = getRegistrySourcePreviewStyle(capabilitySource);
	const specimenStyle: CSSProperties = {
		fontFamily,
		fontFeatureSettings: hasNamedLigatures ? '"liga"' : undefined,
		direction: registry?.primaryDirection ?? 'ltr',
		...sourcePreviewStyle,
	};
	const heading = catalogExpected ? 'Symbol Explorer' : 'Glyph Explorer';
	const description =
		catalogExpected && hasCatalogEntries
			? hasNamedLigatures
				? `Search symbols in ${metadata.family} by name, view their Unicode values, and copy their names.`
				: `Search the symbols in ${metadata.family}, view their Unicode values, and copy individual characters.`
			: `Browse the characters in ${metadata.family}, view their Unicode values, and copy individual characters.`;
	const searchPlaceholder =
		hasCatalogEntries && hasNamedLigatures
			? 'Search symbols by name or code point'
			: 'Search characters or code points';
	const moveGlyphFocus = (
		event: KeyboardEvent<HTMLButtonElement>,
		index: number,
	) => {
		let nextIndex = index;

		switch (event.key) {
			case 'ArrowLeft':
				nextIndex = index - 1;
				break;
			case 'ArrowRight':
				nextIndex = index + 1;
				break;
			case 'ArrowUp':
				nextIndex = index - columnCount;
				break;
			case 'ArrowDown':
				nextIndex = index + columnCount;
				break;
			case 'Home':
				nextIndex = 0;
				break;
			case 'End':
				nextIndex = matchingCharacters.length - 1;
				break;
			default:
				return;
		}

		event.preventDefault();
		nextIndex = Math.min(matchingCharacters.length - 1, Math.max(0, nextIndex));
		const nextCharacter = matchingCharacters[nextIndex];
		if (!nextCharacter) {
			return;
		}

		setSelected(nextCharacter);
		rowVirtualizer.scrollToIndex(Math.floor(nextIndex / columnCount), {
			align: 'auto',
		});
		window.requestAnimationFrame(() => {
			window.requestAnimationFrame(() => {
				document.getElementById(`glyph-${metadata.id}-${nextIndex}`)?.focus();
			});
		});
	};
	const updateQuery = (value: string) => {
		setQuery(value);
		setSelected('');
		catalogRef.current?.scrollTo({ top: 0 });
	};
	const updateGroup = (value: string) => {
		setGroup(value);
		setSelected('');
		setQuery('');
		catalogRef.current?.scrollTo({ top: 0 });
	};
	const primaryCopyValue =
		hasNamedLigatures && activeSymbolName
			? activeSymbolName
			: (activeCharacter ?? '');
	const renderInspector = (variantClass: string) => (
		<aside
			className={`${classes.inspector} ${variantClass}`}
			aria-label={
				activeCharacter
					? activeIsCatalogEntry
						? 'Selected symbol'
						: 'Selected character'
					: catalogExpected
						? 'Symbol details'
						: 'Character details'
			}
		>
			{activeCharacter ? (
				<>
					<GlyphSpecimen
						canInspectMetrics={
							!activeIsCatalogEntry &&
							!activeIsCombiningMark &&
							Array.from(getPreviewCharacter(activeCharacter)).length === 1
						}
						character={getPreviewCharacter(activeCharacter)}
						copied={characterClipboard.copied}
						showLatinGuides={
							/^\p{Script=Latin}$/u.test(activeCharacter) &&
							explorerGroups.all?.includes('H') &&
							explorerGroups.all?.includes('x')
						}
						style={specimenStyle}
					/>
					<strong>{selectedName}</strong>
					<code>{selectedCodePoint}</code>
					<button
						type="button"
						className={classes.primaryCopy}
						data-copied={characterClipboard.copied || undefined}
						onClick={() => characterClipboard.copy(primaryCopyValue)}
					>
						<IconCopy aria-hidden stroke="currentColor" />
						{characterClipboard.copied
							? 'Copied'
							: characterClipboard.error
								? 'Copy failed'
								: hasNamedLigatures && activeSymbolName
									? 'Copy ligature'
									: activeIsCatalogEntry
										? 'Copy symbol'
										: activeIsCombiningMark
											? 'Copy mark'
											: 'Copy character'}
					</button>
					{selectedUnicode && (
						<button
							type="button"
							className={classes.secondaryCopy}
							onClick={() => codeClipboard.copy(selectedUnicode)}
						>
							<IconCopy aria-hidden />
							{codeClipboard.copied
								? 'Copied'
								: codeClipboard.error
									? 'Copy failed'
									: `Copy ${selectedUnicode}`}
						</button>
					)}
					{(characterClipboard.error || codeClipboard.error) && (
						<p className={classes.copyError} role="status">
							Clipboard access was blocked. Select the character or code shown
							above and copy it manually.
						</p>
					)}
				</>
			) : (
				<div className={classes.inspectorEmpty}>
					<h3>{catalogExpected ? 'Select a symbol' : 'Select a character'}</h3>
					<p>
						{catalogExpected
							? 'Choose any symbol to inspect its mapping and copy it.'
							: 'Choose any glyph to inspect its Unicode value and copy it.'}
					</p>
				</div>
			)}
		</aside>
	);

	return (
		<section
			className={localFace ? classes.embedded : classes.page}
			aria-labelledby={localFace ? undefined : 'characters-heading'}
		>
			<style>{sourceCSS}</style>

			{!localFace && (
				<div className={classes.headingRow}>
					<div>
						<h2 id="characters-heading">{heading}</h2>
						<p>
							{collecting
								? 'Select the characters you need. Select one again to remove it.'
								: description}
						</p>
					</div>
				</div>
			)}

			<div className={classes.filters}>
				<label
					className={classes.search}
					htmlFor={`character-search-${metadata.id}`}
				>
					<IconSearch aria-hidden height={18} />
					<VisuallyHidden>
						{hasCatalogEntries ? 'Search symbols' : 'Search characters'}
					</VisuallyHidden>
					<input
						id={`character-search-${metadata.id}`}
						type="search"
						autoCapitalize="none"
						autoComplete="off"
						autoCorrect="off"
						maxLength={maxSearchLength}
						placeholder={searchPlaceholder}
						spellCheck={false}
						value={query}
						onChange={(event) => updateQuery(event.currentTarget.value)}
					/>
				</label>
				{hasCatalogEntries && groupLabels.length > 1 ? (
					<DropdownSimple
						label={
							groupLabels.find((item) => item.value === activeGroup)?.label ??
							'All categories'
						}
						ariaLabel="Filter symbols by category"
						items={groupLabels.map((item) => ({
							...item,
							isRefined: item.value === activeGroup,
						}))}
						refine={updateGroup}
						w={180}
						dropdownWidth={220}
					/>
				) : groupLabels.length > 1 ? (
					<fieldset
						className={classes.groupSwitch}
						aria-label="Character group"
					>
						{groupLabels.map((item) => (
							<button
								key={item.value}
								type="button"
								aria-pressed={activeGroup === item.value}
								onClick={() => updateGroup(item.value)}
							>
								{item.label}
							</button>
						))}
					</fieldset>
				) : null}
			</div>
			<div className={classes.resultSummary}>
				<span aria-live="polite" aria-atomic="true">
					{announcedResultSummary}
				</span>
				{!catalogExpected && (onSubset || (registry && capabilitySource)) && (
					<button
						type="button"
						aria-pressed={collecting}
						onClick={() => setCollecting(!collecting)}
					>
						{collecting
							? 'Inspect individually'
							: picked.size
								? `Resume selection (${picked.size})`
								: 'Select characters'}
					</button>
				)}
			</div>

			<FontSkeleton
				name="font-detail-glyph-explorer"
				family={previewFamily}
				weight={
					typeof sourcePreviewStyle.fontWeight === 'number'
						? sourcePreviewStyle.fontWeight
						: 400
				}
				style={sourcePreviewStyle.fontStyle}
			>
				{collecting ? (
					<div className={classes.selection}>
						<span role="status">{picked.size} selected</span>
						<span className={classes.picks} style={specimenStyle}>
							{chosenText}
						</span>
						{picked.size > 0 && (
							<button type="button" onClick={() => picked.clear()}>
								Clear
							</button>
						)}
						{registry && capabilitySource ? (
							<SubsetAction
								registry={registry}
								source={capabilitySource}
								text={chosenText}
							/>
						) : (
							<button
								type="button"
								disabled={!picked.size}
								onClick={() => onSubset?.(chosenText)}
							>
								Use selected characters
							</button>
						)}
					</div>
				) : (
					renderInspector(classes.mobileInspector)
				)}

				<div
					className={classes.explorer}
					data-selecting={collecting || undefined}
				>
					<div className={classes.catalog} ref={mergedCatalogRef}>
						<fieldset
							className={classes.grid}
							style={specimenStyle}
							data-glyph-grid
						>
							<VisuallyHidden component="legend">
								{metadata.family} character results
							</VisuallyHidden>
							<div
								className={classes.virtualGrid}
								style={{ height: virtualGridHeight }}
							>
								{renderedRows.map((virtualRow) => {
									const row = characterRows[virtualRow.index] ?? [];
									return (
										<div
											key={virtualRow.key}
											className={classes.virtualRow}
											style={{
												gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))`,
												transform: `translateY(${virtualRow.start}px)`,
											}}
										>
											{row.map((character, columnIndex) => {
												const index =
													virtualRow.index * columnCount + columnIndex;
												const catalogEntry = isSymbolKey(character);
												const displayCharacter = getPreviewCharacter(character);
												const symbolCodepoint = getSymbolCodepoint(character);
												const symbolLabel =
													symbolCodepoint === undefined
														? ''
														: `, ${formatCodepoint(symbolCodepoint)}`;

												return (
													<button
														key={`${activeGroup}-${character}`}
														id={`glyph-${metadata.id}-${index}`}
														type="button"
														aria-label={
															catalogEntry
																? `${getSymbolName(character)}${hasNamedLigatures ? `, name ligature ${getSymbolName(character)}` : ''}${symbolLabel}`
																: `${getCharacterName(character)}, ${getCodePoints(character)}${isCombiningMark(character) ? `, previewed on ${markPreviewBase.trim() || 'a spacing guide'}` : ''}`
														}
														aria-pressed={
															collecting
																? picked.has(character)
																: activeCharacter === character
														}
														tabIndex={focusableCharacter === character ? 0 : -1}
														onClick={() => choose(character)}
														onFocus={(event) =>
															focusCharacter(character, event.currentTarget)
														}
														onKeyDown={(event) => moveGlyphFocus(event, index)}
													>
														{displayCharacter}
													</button>
												);
											})}
										</div>
									);
								})}
							</div>
							{matchingCharacters.length === 0 && (
								<div className={classes.empty}>
									<p>
										{!characterGroups && !catalog
											? 'Exact source coverage is not published for this font.'
											: query
												? `No ${hasCatalogEntries ? 'symbols' : 'characters'} match “${query}”.`
												: 'No mapped characters are available for this source.'}
									</p>
									{query && (
										<button type="button" onClick={() => updateQuery('')}>
											Clear search
										</button>
									)}
								</div>
							)}
						</fieldset>
					</div>

					{!collecting && renderInspector(classes.desktopInspector)}
				</div>
			</FontSkeleton>
		</section>
	);
};
