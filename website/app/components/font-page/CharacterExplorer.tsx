import type { GetFamilySymbolsResponse } from '@fontsource-utils/api';
import { VisuallyHidden } from '@mantine/core';
import {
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
	useMemo,
	useRef,
	useState,
} from 'react';

import { DropdownSimple } from '@/components/Dropdown';
import { IconCopy } from '@/components/icons';
import { Skeleton } from '@/components/Skeleton';
import { useCopyFeedback } from '@/design-system/controls/CopyAction';
import { SearchField } from '@/design-system/controls/SearchField';
import { useFontPreview } from '@/hooks/useFontPreview';
import { formatCodepoint, formatFontLabel } from '@/utils/font-labels';
import type { FontPageMetadata } from '@/utils/font-package';
import {
	getRegistrySourcePreviewFamily,
	registrySourcePreviewFamily,
} from '@/utils/font-preview';
import { getFontDisplayName } from '@/utils/font-summary';
import {
	type CharacterCoverage,
	getRegistrySourcePreviewStyle,
	type RegistryFamily,
	type RegistrySource,
	usesNameLigatures,
} from '@/utils/registry';
import classes from './CharacterExplorer.module.css';
import { GlyphSpecimen } from './GlyphSpecimen';
import { PreviewFont } from './PreviewFont';
import { SubsetAction } from './SubsetAction';
import {
	getCodePoints,
	getSymbolCodepoint,
	getSymbolDisplayValue,
	getSymbolName,
	isCombiningMark,
	isSymbolKey,
	useCharacterCatalog,
} from './useCharacterCatalog';

interface CharacterExplorerProps {
	metadata: Pick<FontPageMetadata, 'id' | 'family'>;
	registry?: RegistryFamily;
	localFace?: string;
	onSubset?: (text: string) => void;
	symbols?: GetFamilySymbolsResponse;
	capabilities: CharacterCoverage;
	capabilitySource?: RegistrySource;
}

const getCharacterName = (character: string) =>
	isCombiningMark(character) ? 'Combining mark' : `Character ${character}`;

const glyphCellSize = 58;
const glyphGridInlineInset = 12;
const glyphGridScrollbarReserve = 12;
const glyphGridReservedInlineSpace =
	glyphGridInlineInset * 2 + glyphGridScrollbarReserve;
const initialGlyphRowCount = 8;
const maxSearchLength = 256;

export const CharacterExplorer = ({
	metadata,
	registry,
	symbols,
	capabilities,
	capabilitySource,
	localFace,
	onSubset,
}: CharacterExplorerProps) => {
	const displayName = getFontDisplayName(metadata, registry);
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
	const mounted = useMounted();
	const {
		matchingCharacters,
		resultSummary,
		hasCatalogEntries,
		loading,
		explorerGroups,
		groupLabels,
		activeGroup,
		setGroup,
		query,
		setQuery,
	} = useCharacterCatalog(capabilities, symbols, mounted);
	const catalogRef = useRef<HTMLDivElement>(null);
	const { ref: catalogSizeRef, width: catalogWidth } =
		useElementSize<HTMLDivElement>();
	const mergedCatalogRef = useMergedRef(catalogRef, catalogSizeRef);
	const characterClipboard = useCopyFeedback();
	const codeClipboard = useCopyFeedback();
	const previewFamily =
		localFace ??
		(capabilitySource
			? getRegistrySourcePreviewFamily(capabilitySource)
			: registrySourcePreviewFamily);
	const fontFamily = `"${previewFamily}", "Fallback Outline"`;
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
	const status = useFontPreview({
		family: previewFamily,
		weights: [
			typeof sourcePreviewStyle.fontWeight === 'number'
				? sourcePreviewStyle.fontWeight
				: 400,
		],
		style: sourcePreviewStyle.fontStyle,
	});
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
				? `Search symbols in ${displayName} by name, view their Unicode values, and copy their names.`
				: `Search the symbols in ${displayName}, view their Unicode values, and copy individual characters.`
			: `Browse the characters in ${displayName}, view their Unicode values, and copy individual characters.`;
	const searchPlaceholder =
		hasCatalogEntries && hasNamedLigatures
			? 'Name or code point'
			: 'Character or code point';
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
	const showInspector = !collecting && matchingCharacters.length > 0;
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
						aria-live="polite"
						data-copied={characterClipboard.copied || undefined}
						onClick={() => characterClipboard.copy(primaryCopyValue)}
					>
						<IconCopy aria-hidden stroke="currentColor" />
						{characterClipboard.feedback ??
							(hasNamedLigatures && activeSymbolName
								? 'Copy ligature'
								: activeIsCatalogEntry
									? 'Copy symbol'
									: activeIsCombiningMark
										? 'Copy mark'
										: 'Copy character')}
					</button>
					{selectedUnicode && (
						<button
							type="button"
							className={classes.secondaryCopy}
							aria-live="polite"
							onClick={() => codeClipboard.copy(selectedUnicode)}
						>
							<IconCopy aria-hidden />
							{codeClipboard.feedback ?? `Copy ${selectedUnicode}`}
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
							? 'See the symbol’s Unicode value and copy it.'
							: 'See the character’s Unicode value and copy it.'}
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
			{capabilitySource && <PreviewFont source={capabilitySource} />}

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
				<SearchField
					id={`character-search-${metadata.id}`}
					className={classes.search}
					label={hasCatalogEntries ? 'Search symbols' : 'Search characters'}
					autoCapitalize="none"
					autoCorrect="off"
					maxLength={maxSearchLength}
					spellCheck={false}
					placeholder={searchPlaceholder}
					value={query}
					onChange={updateQuery}
				/>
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
				{(collecting || matchingCharacters.length > 0 || picked.size > 0) &&
					!catalogExpected &&
					(onSubset || (registry && capabilitySource)) && (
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

			<Skeleton
				name="font-detail-glyph-explorer"
				loading={status === 'loading'}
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
					showInspector && renderInspector(classes.mobileInspector)
				)}

				<div
					className={classes.explorer}
					data-grid-only={!showInspector || undefined}
				>
					<div className={classes.catalog} ref={mergedCatalogRef}>
						<fieldset
							className={classes.grid}
							style={specimenStyle}
							data-glyph-grid
						>
							<VisuallyHidden component="legend">
								{displayName} character results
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
										{loading
											? 'Character coverage isn’t available for this font file.'
											: query
												? `No ${hasCatalogEntries ? 'symbols' : 'characters'} match “${query}”.`
												: 'No Unicode mappings are available for this font file.'}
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

					{showInspector && renderInspector(classes.desktopInspector)}
				</div>
			</Skeleton>
		</section>
	);
};
