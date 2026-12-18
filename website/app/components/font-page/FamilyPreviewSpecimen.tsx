import { batch } from '@legendapp/state';
import { observer, useValue } from '@legendapp/state/react';
import { Textarea, VisuallyHidden } from '@mantine/core';
import {
	IconAdjustmentsHorizontal,
	IconAlignCenter,
	IconAlignLeft,
	IconAlignRight,
} from '@tabler/icons-react';
import { type CSSProperties, useEffect, useMemo, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router';

import { LanguagePicker } from '@/components/LanguagePicker';
import { Skeleton } from '@/components/Skeleton';
import { CopyAction } from '@/design-system/controls/CopyAction';
import { SegmentedField } from '@/design-system/controls/SegmentedField';
import { useFontPreview } from '@/hooks/useFontPreview';
import { fontWeightNames } from '@/utils/font-labels';
import {
	getFontFamilyStack,
	getFontPreviewFamily,
	getPreviewLanguageTag,
	getRegistrySourcePreviewCSS,
	getRegistrySourcePreviewFamily,
	specimenSettings,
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
import { buildFamilyUsageCSS } from './family-use-css';

function usePreviewLanguage() {
	const model = usePreviewEditor();
	const selectedLanguageId = useValue(model.state$.selectedLanguageId);
	const hasCustomText = useValue(() => model.state$.customText.get() !== null);
	const selectedLanguage = model.languages.find(
		(language) => language.id === selectedLanguageId,
	);
	// A typed or generic preset can be in a different script from the font.
	if (hasCustomText && !selectedLanguage) {
		return {
			selectedLanguage,
			previewDirection: 'auto' as const,
			previewLanguage: undefined,
		};
	}
	const sampleLanguage =
		selectedLanguage ??
		getRecommendedPreviewLanguage(
			{ ...model.metadata, ...model.registry },
			model.languages,
		);
	const previewDirection =
		sampleLanguage?.direction ?? model.registry.primaryDirection ?? 'ltr';
	return {
		selectedLanguage,
		previewDirection,
		previewLanguage: getPreviewLanguageTag(sampleLanguage),
	};
}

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
	const verifiedLanguages = useValue(() => getActiveLanguages(model));
	const { selectedLanguage, previewDirection } = usePreviewLanguage();
	const selectedLanguageId = selectedLanguage?.id;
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
					<LanguagePicker
						preview={{
							label:
								customText !== null
									? 'Custom text'
									: (selectedLanguage?.preferredName ??
										selectedLanguage?.name ??
										'Recommended'),
							primaryLanguage: model.registry.primaryLanguage,
						}}
						languages={model.familyKind === 'symbols' ? [] : verifiedLanguages}
						selected={customText === null ? [selectedLanguageId ?? ''] : []}
						refine={selectLanguage}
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
	const { previewLanguage, previewDirection } = usePreviewLanguage();
	const activeSource = useValue(() => getActiveSource(model));
	const featureTags = useValue(() => getActiveFeatureTags(model));
	const availableWeights = getAvailableWeights(model.metadata.weights);
	const packagePreviewFamily = getFontPreviewFamily(
		model.metadata,
		Boolean(model.variable),
	);
	const activePreviewFamily = activeSource
		? getRegistrySourcePreviewFamily(activeSource)
		: packagePreviewFamily;
	const face = useMemo(
		() => ({
			id: model.metadata.id,
			family: activePreviewFamily,
			source: activeSource,
			weights: [typography.weight],
			style: typography.italic ? 'italic' : 'normal',
		}),
		[
			model.metadata.id,
			activePreviewFamily,
			activeSource,
			typography.weight,
			typography.italic,
		],
	);
	const status = useFontPreview({ ...face, text: activeText });
	const [loaded, setLoaded] = useState<typeof face>();
	useEffect(() => {
		if (status === 'ready') {
			setLoaded(face);
		}
	}, [face, status]);

	// Keep the last face and its @font-face rule until the replacement is ready.
	const pending = status === 'loading' && loaded?.id === face.id;
	const visible = pending ? loaded : face;
	const fontFamily = getFontFamilyStack(
		{ ...model.metadata, family: visible.family },
		false,
		model.registry,
	);
	// A variable source can render every row; static families with several
	// weights still need each packaged face for the comparison.
	const useActiveSourceForCompare =
		activeSource &&
		(activeSource.type === 'variable' || availableWeights.length === 1);
	// Only packaged comparisons need additional faces beyond the canvas face.
	const comparePackages = mode === 'compare' && !useActiveSourceForCompare;
	const compareStatus = useFontPreview({
		enabled: comparePackages,
		family: packagePreviewFamily,
		weights: availableWeights,
		text: activeText,
	});
	const hasNamedLigatures = usesNameLigatures(model.registry);
	const features = Object.fromEntries(
		featureTags.map((tag) => [tag, Boolean(featureValues[tag])]),
	);
	if (hasNamedLigatures && !featureTags.includes('liga')) {
		features.liga = true;
	}
	const variationAxes =
		activeSource?.type === 'variable' &&
		activeSource.axes.some((axis) => axis.tag === 'ital')
			? { ...axisValues, ital: Number(typography.italic) }
			: axisValues;
	const {
		fontVariationSettings: variationSettings,
		fontFeatureSettings: featureSettings,
	} = specimenSettings(variationAxes, features);
	const previewStyle = {
		'--preview-size': `${typography.size}px`,
		fontFamily,
		fontWeight: visible.weights[0],
		fontStyle: visible.style,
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
			...(previewDirection === 'auto'
				? []
				: [`direction: ${previewDirection}`]),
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
					<CopyAction inline value={styleCSS} label="Copy style CSS" />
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
						<Skeleton
							name="font-detail-weight-strip"
							loading={comparePackages && compareStatus === 'loading'}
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
						</Skeleton>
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
		<>
			{loaded?.id === face.id &&
				loaded.source?.type === 'static' &&
				model.registry.sources.map((source) =>
					source.previewUrl &&
					source.sha256 !== loaded.source?.sha256 &&
					model.registry.distribution.static?.some(
						(entry) =>
							entry.style === loaded.style && entry.source === source.sha256,
					) ? (
						<link
							key={source.sha256}
							rel="preload"
							as="font"
							type="font/woff2"
							crossOrigin="anonymous"
							href={
								new URL(source.previewUrl, 'https://api.fontsource.org').href
							}
						/>
					) : null,
				)}
			{(pending && loaded.family !== face.family ? [loaded, face] : [face]).map(
				({ family, source }) =>
					source && (
						<style key={family}>
							{getRegistrySourcePreviewCSS(source, family)}
						</style>
					),
			)}
			<Skeleton
				name="font-detail-canvas"
				loading={status === 'loading' && !pending}
				className={classes.canvasSkeleton}
			>
				{content}
			</Skeleton>
		</>
	);
});

export { PreviewCanvas, PreviewToolbar };
