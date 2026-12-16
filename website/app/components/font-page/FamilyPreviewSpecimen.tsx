import { batch } from '@legendapp/state';
import { observer, useValue } from '@legendapp/state/react';
import { CopyButton, Textarea, VisuallyHidden } from '@mantine/core';
import {
	IconAdjustmentsHorizontal,
	IconAlignCenter,
	IconAlignLeft,
	IconAlignRight,
} from '@tabler/icons-react';
import { type CSSProperties, useEffect } from 'react';
import { useLocation, useSearchParams } from 'react-router';

import { DropdownSimple } from '@/components/Dropdown';
import { SegmentedField } from '@/design-system/controls/SegmentedField';
import { fontWeightNames } from '@/utils/font-labels';
import {
	getFontFamilyStack,
	getFontPreviewFamily,
	getPreviewLanguageTag,
	getRegistrySourcePreviewFamily,
} from '@/utils/font-preview';
import { getRecommendedPreviewLanguage } from '@/utils/language/language';
import { rememberPreview } from '@/utils/preview-handoff';
import type { PreviewMode } from '@/utils/preview-text';
import { usesNameLigatures } from '@/utils/registry';
import classes from './FamilyPreview.module.css';
import { usePreviewEditor } from './FamilyPreviewContext';
import { PreviewCoverage } from './FamilyPreviewCoverage';
import {
	getActiveFeatureTags,
	getActiveLanguages,
	getActivePreviewText,
	getActiveSource,
	getAvailableWeights,
	modeLabels,
	updateCurrentTypography,
} from './FamilyPreviewState';
import { FontSkeleton } from './FontSkeleton';
import { buildFamilyUsageCSS } from './family-use-css';

const PreviewToolbar = observer(() => {
	const model = usePreviewEditor();
	const [searchParams, setSearchParams] = useSearchParams();
	const stateMode = useValue(model.state$.mode);
	const requestedMode = searchParams.get('view');
	const mode: PreviewMode =
		model.familyKind !== 'symbols' &&
		modeLabels.some((option) => option.value === requestedMode)
			? (requestedMode as PreviewMode)
			: 'headline';
	const alignment = useValue(model.state$.typographyByMode[mode].alignment);
	const selectedLanguageId = useValue(model.state$.selectedLanguageId);
	const verifiedLanguages = useValue(() => getActiveLanguages(model));
	const selectedLanguage = model.languages.find(
		(language) => language.id === selectedLanguageId,
	);
	const sampleLanguage =
		selectedLanguage ??
		getRecommendedPreviewLanguage(
			{ ...model.metadata, ...model.registry },
			model.languages,
		);
	const previewDirection =
		sampleLanguage?.direction ?? model.registry.primaryDirection ?? 'ltr';
	const StartAlignmentIcon =
		previewDirection === 'rtl' ? IconAlignRight : IconAlignLeft;
	const EndAlignmentIcon =
		previewDirection === 'rtl' ? IconAlignLeft : IconAlignRight;
	const alignmentOptions = [
		['start', 'Align text to start', StartAlignmentIcon],
		['center', 'Center text', IconAlignCenter],
		['end', 'Align text to end', EndAlignmentIcon],
	] as const;
	useEffect(() => {
		if (stateMode !== mode) {
			model.state$.mode.set(mode);
		}
	}, [mode, model, stateMode]);
	const selectMode = (nextMode: PreviewMode) => {
		if (nextMode === mode) {
			return;
		}
		const next = new URLSearchParams(searchParams);
		if (nextMode === 'headline') {
			next.delete('view');
		} else {
			next.set('view', nextMode);
		}
		setSearchParams(next, {
			defaultShouldRevalidate: false,
			preventScrollReset: true,
		});
	};
	const customText = useValue(model.state$.customText);
	const languageItems = [
		{
			label: 'Recommended',
			value: '',
			isRefined: !selectedLanguageId && customText === null,
		},
		...(model.familyKind === 'symbols' ? [] : verifiedLanguages).map(
			(language) => ({
				label:
					language.autonym && language.autonym !== language.name
						? `${language.preferredName ?? language.name} · ${language.autonym}`
						: (language.preferredName ?? language.name),
				value: language.id,
				isRefined: language.id === selectedLanguageId && customText === null,
			}),
		),
	];
	const selectLanguage = (languageId: string) => {
		batch(() => {
			model.state$.selectedLanguageId.set(languageId);
			model.state$.customText.set(null);
		});
	};
	const openSettings = () => {
		document
			.getElementById(`font-preview-${mode}-text`)
			?.scrollIntoView({ block: 'start' });
		model.state$.inspectorOpened.set(true);
	};

	return (
		<div className={classes.specimenToolbar}>
			{model.familyKind !== 'symbols' && (
				<SegmentedField
					density="compact"
					className={classes.modeChooser}
					aria-label="Preview view"
					value={mode}
					data={modeLabels}
					onChange={(value) => selectMode(value as PreviewMode)}
				/>
			)}
			<div className={classes.toolbarActions}>
				<div className={classes.languageControl}>
					<DropdownSimple
						label={
							customText !== null
								? 'Custom text'
								: (selectedLanguage?.preferredName ??
									selectedLanguage?.name ??
									'Recommended')
						}
						ariaLabel="Preview sample"
						items={languageItems}
						searchable={verifiedLanguages.length > 6}
						refine={selectLanguage}
						w="100%"
						dropdownWidth={280}
					/>
				</div>
				{model.familyKind !== 'symbols' && (
					<fieldset className={classes.alignmentControl}>
						<VisuallyHidden component="legend">
							Preview text alignment
						</VisuallyHidden>
						{alignmentOptions.map(([value, label, Icon]) => (
							<button
								key={value}
								type="button"
								aria-label={label}
								aria-pressed={alignment === value}
								onClick={() =>
									updateCurrentTypography(model, { alignment: value })
								}
							>
								<Icon aria-hidden size={17} stroke={1.8} />
							</button>
						))}
					</fieldset>
				)}
				<button
					type="button"
					className={classes.adjustButton}
					onClick={openSettings}
				>
					<IconAdjustmentsHorizontal aria-hidden size={18} stroke={1.8} />
					Settings
				</button>
			</div>
		</div>
	);
});

const PreviewCanvas = observer(() => {
	const model = usePreviewEditor();
	const mode = useValue(model.state$.mode);
	const activeText = useValue(() => getActivePreviewText(model));
	const typography = useValue(model.state$.typographyByMode[mode]);
	const axisValues = useValue(model.state$.axisValues);
	const featureValues = useValue(model.state$.featureValues);
	const selectedLanguageId = useValue(model.state$.selectedLanguageId);
	const activeSource = useValue(() => getActiveSource(model));
	const featureTags = useValue(() => getActiveFeatureTags(model));
	const availableWeights = getAvailableWeights(model.metadata.weights);
	const selectedLanguage = model.languages.find(
		(language) => language.id === selectedLanguageId,
	);
	const packagePreviewFamily = getFontPreviewFamily(
		model.metadata,
		Boolean(model.variable),
	);
	const activePreviewFamily = activeSource
		? getRegistrySourcePreviewFamily(activeSource)
		: packagePreviewFamily;
	const fontFamily = getFontFamilyStack(
		{ ...model.metadata, family: activePreviewFamily },
		false,
		model.registry,
	);
	// A variable source can render every row; static families with several
	// weights still need each packaged face for the comparison.
	const useActiveSourceForCompare =
		activeSource &&
		(activeSource.type === 'variable' || availableWeights.length === 1);
	const sampleLanguage =
		selectedLanguage ??
		getRecommendedPreviewLanguage(
			{ ...model.metadata, ...model.registry },
			model.languages,
		);
	const previewDirection =
		sampleLanguage?.direction ?? model.registry.primaryDirection ?? 'ltr';
	const previewLanguage = getPreviewLanguageTag(sampleLanguage);
	const hasNamedLigatures = usesNameLigatures(model.registry);
	const featureSettings = [
		...featureTags.map((tag) => `"${tag}" ${featureValues[tag] ? 1 : 0}`),
		...(hasNamedLigatures && !featureTags.includes('liga') ? ['"liga" 1'] : []),
	].join(', ');
	const variationAxes =
		activeSource?.type === 'variable' &&
		activeSource.axes.some((axis) => axis.tag === 'ital')
			? { ...axisValues, ital: Number(typography.italic) }
			: axisValues;
	const variationSettings = Object.entries(variationAxes)
		.map(([axis, value]) => `"${axis}" ${value}`)
		.join(', ');
	const previewStyle = {
		'--preview-size': `${typography.size}px`,
		fontFamily,
		fontWeight: typography.weight,
		fontStyle: typography.italic ? 'italic' : 'normal',
		letterSpacing: `${typography.tracking}px`,
		lineHeight: typography.lineHeight,
		textAlign: typography.alignment,
		fontFeatureSettings: featureSettings || undefined,
		fontVariationSettings: variationSettings || undefined,
	} as CSSProperties;
	const editorLabel =
		model.familyKind === 'symbols'
			? hasNamedLigatures
				? 'Symbol name or character'
				: 'Symbol character'
			: mode === 'headline'
				? 'Headline text'
				: 'Paragraph text';
	const textInputId = `font-preview-${mode}-text`;
	const setActiveText = (text: string) => model.state$.customText.set(text);
	const styleCSS = buildFamilyUsageCSS(
		model.metadata,
		activeSource ? activeSource.type === 'variable' : Boolean(model.variable),
		typography.weight,
		typography.italic ? 'italic' : 'normal',
		[
			`font-size: ${typography.size}px`,
			`line-height: ${typography.lineHeight}`,
			`letter-spacing: ${typography.tracking}px`,
			`direction: ${previewDirection}`,
			`text-align: ${typography.alignment}`,
			...(variationSettings
				? [`font-variation-settings: ${variationSettings}`]
				: []),
			...(featureSettings ? [`font-feature-settings: ${featureSettings}`] : []),
		],
	);
	const { key } = useLocation();
	useEffect(() => {
		if (!activeSource || mode === 'compare' || model.familyKind === 'symbols') {
			return;
		}
		rememberPreview({
			key,
			familyId: model.metadata.id,
			sourceHash: activeSource.sha256,
			styleCSS,
			preview: {
				text: activeText,
				size: typography.size,
				tracking: typography.tracking,
				alignment: typography.alignment,
				lineHeight: typography.lineHeight,
				axes: { ...variationAxes, wght: typography.weight },
				features: Object.fromEntries(
					featureTags.map((tag) => [tag, !!featureValues[tag]]),
				),
			},
		});
	}, [
		activeSource,
		mode,
		model.familyKind,
		model.metadata.id,
		key,
		activeText,
		typography,
		variationAxes,
		featureTags,
		featureValues,
		styleCSS,
	]);
	const editorHeader = (
		<div className={classes.editorHeader}>
			<label htmlFor={textInputId}>{editorLabel}</label>
			{mode !== 'compare' && model.familyKind !== 'symbols' && (
				<div className={classes.previewActions}>
					<CopyButton value={styleCSS}>
						{({ copied, copy }) => (
							<button type="button" onClick={copy}>
								{copied ? 'Copied' : 'Copy style CSS'}
							</button>
						)}
					</CopyButton>
				</div>
			)}
		</div>
	);

	const content = (() => {
		if (mode === 'waterfall' || mode === 'compare') {
			const sizes = Array.from(
				new Set(
					[1, 0.72, 0.48, 0.3].map((scale) =>
						Math.max(12, Math.round(typography.size * scale)),
					),
				),
			);
			return (
				<div
					className={classes.derivedCanvas}
					dir={previewDirection}
					lang={previewLanguage}
				>
					{mode === 'waterfall' ? (
						<div className={classes.waterfall}>
							{sizes.map((previewSize, index) => (
								<div key={previewSize}>
									<span>{previewSize}</span>
									<Textarea
										id={index === 0 ? textInputId : undefined}
										aria-label={`Waterfall text at ${previewSize} pixels`}
										unstyled
										autosize
										minRows={1}
										classNames={{ input: classes.sampleInput }}
										styles={{
											input: { ...previewStyle, fontSize: previewSize },
										}}
										value={activeText}
										spellCheck={false}
										onChange={(event) =>
											setActiveText(event.currentTarget.value)
										}
									/>
								</div>
							))}
						</div>
					) : (
						<FontSkeleton
							name="font-detail-weight-strip"
							family={
								useActiveSourceForCompare
									? activePreviewFamily
									: packagePreviewFamily
							}
							weights={availableWeights}
							text={activeText}
							className={classes.compareSkeleton}
						>
							<div className={classes.compareGrid}>
								{availableWeights.map((value, index) => (
									<div key={value}>
										<span>
											{fontWeightNames[value] ?? 'Weight'} {value}
										</span>
										<Textarea
											id={index === 0 ? textInputId : undefined}
											aria-label={`Comparison text at weight ${value}`}
											unstyled
											autosize
											minRows={1}
											classNames={{ input: classes.sampleInput }}
											value={activeText}
											spellCheck={false}
											onChange={(event) =>
												setActiveText(event.currentTarget.value)
											}
											styles={{
												input: {
													...previewStyle,
													fontFamily: useActiveSourceForCompare
														? fontFamily
														: getFontFamilyStack(
																model.metadata,
																Boolean(model.variable),
																model.registry,
															),
													fontWeight: value,
													fontSize: typography.size,
												},
											}}
										/>
									</div>
								))}
							</div>
						</FontSkeleton>
					)}
					<PreviewCoverage />
				</div>
			);
		}

		return (
			<div className={classes.canvasField} data-mode={mode}>
				{editorHeader}
				<textarea
					id={textInputId}
					className={classes.canvas}
					rows={mode === 'paragraph' ? 6 : 3}
					style={previewStyle}
					dir={previewDirection}
					lang={previewLanguage}
					value={activeText}
					spellCheck={false}
					onChange={(event) => setActiveText(event.currentTarget.value)}
				/>
				<PreviewCoverage />
			</div>
		);
	})();

	return (
		<FontSkeleton
			name="font-detail-canvas"
			family={activePreviewFamily}
			weight={typography.weight}
			style={typography.italic ? 'italic' : 'normal'}
			text={activeText}
			className={classes.canvasSkeleton}
		>
			{content}
		</FontSkeleton>
	);
});

export { PreviewCanvas, PreviewToolbar };
