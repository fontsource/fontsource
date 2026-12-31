import { batch } from '@legendapp/state';
import { observer, useValue } from '@legendapp/state/react';
import { VisuallyHidden } from '@mantine/core';
import { useMounted } from '@mantine/hooks';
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
import { SpecimenEditor } from '@/design-system/controls/SpecimenEditor';
import { Feedback } from '@/design-system/patterns/Feedback';
import { useFontPreview, usePendingPreview } from '@/hooks/useFontPreview';
import { fontWeightNames } from '@/utils/font-labels';
import {
	getFontFamilyStack,
	getFontPreviewFamily,
	getPreviewLanguageTag,
	getPreviewStylePresets,
	getRegistrySourcePreviewFamily,
	getWeightPreview,
	specimenSettings,
	specimenSubset,
} from '@/utils/font-preview';
import { getRecommendedPreviewLanguage } from '@/utils/language/language';
import type { PreviewMode } from '@/utils/preview-defaults';
import { rememberPreview } from '@/utils/preview-handoff';
import { usesNameLigatures } from '@/utils/registry';
import classes from './FamilyPreview.module.css';
import { usePreviewEditor } from './FamilyPreviewContext';
import { PreviewCoverage } from './FamilyPreviewCoverage';
import {
	getActiveCapabilities,
	getActiveFeatureTags,
	getActivePreviewText,
	getActiveSource,
	getAvailableWeights,
	getSelectedLanguage,
	getVerifiedLanguages,
	hasFeatureOverrides,
	modeLabels,
	updateCurrentTypography,
} from './FamilyPreviewState';
import { buildFamilyUsageCSS } from './family-use-css';
import { PreviewFont } from './PreviewFont';

function usePreviewLanguage() {
	const model = usePreviewEditor();
	const selectedLanguage = useValue(() => getSelectedLanguage(model));
	const hasCustomText = useValue(() => model.state$.customText.get() !== null);
	// A typed or generic preset can be in a different script from the font.
	if (hasCustomText && !selectedLanguage) {
		return {
			hasCustomText,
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
		hasCustomText,
		selectedLanguage,
		previewDirection,
		previewLanguage: getPreviewLanguageTag(sampleLanguage),
	};
}

const PreviewToolbar = observer(() => {
	const model = usePreviewEditor();
	const [searchParams, setSearchParams] = useSearchParams();
	const { mode } = model;
	const alignment = useValue(model.state$.typographyByMode[mode].alignment);
	const capabilities = useValue(() => getActiveCapabilities(model));
	const { languages, status } = useValue(model.state$.catalog);
	const verifiedLanguages = useMemo(
		() => getVerifiedLanguages(languages, capabilities),
		[languages, capabilities],
	);
	const { hasCustomText, selectedLanguage, previewDirection } =
		usePreviewLanguage();
	const loadLanguages = () => {
		if (status === 'idle' || status === 'failed') {
			model.state$.catalog.status.set('loading');
		}
	};
	const selectedId = useValue(model.state$.selectedLanguageId);
	const languageLabel =
		selectedLanguage?.preferredName ??
		selectedLanguage?.name ??
		(selectedId && status === 'loading'
			? `Loading ${selectedId}…`
			: selectedId && status === 'failed'
				? `Retry ${selectedId}`
				: 'Recommended');
	const StartAlignmentIcon =
		previewDirection === 'rtl' ? IconAlignRight : IconAlignLeft;
	const EndAlignmentIcon =
		previewDirection === 'rtl' ? IconAlignLeft : IconAlignRight;
	const alignmentOptions = [
		['start', 'Align text to start', StartAlignmentIcon],
		['center', 'Center text', IconAlignCenter],
		['end', 'Align text to end', EndAlignmentIcon],
	] as const;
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
							label: hasCustomText ? 'Custom text' : languageLabel,
							primaryLanguage: model.registry.primaryLanguage,
							load: model.languageCatalog ? loadLanguages : undefined,
							status,
						}}
						languages={model.familyKind === 'symbols' ? [] : verifiedLanguages}
						selected={hasCustomText ? [] : [selectedLanguage?.id ?? '']}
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
	const { mode } = model;
	const activeText = useValue(() => getActivePreviewText(model));
	const typography = useValue(model.state$.typographyByMode[mode]);
	const axisValues = useValue(model.state$.axisValues);
	const featureValues = useValue(model.state$.featureValues);
	const { hasCustomText, previewLanguage, previewDirection } =
		usePreviewLanguage();
	const activeSource = useValue(() => getActiveSource(model));
	const featureTags = useValue(() => getActiveFeatureTags(model));
	const availableWeights = getAvailableWeights(model.metadata.weights);
	const presets = useMemo(
		() => getPreviewStylePresets(model.registry, model.metadata),
		[model.registry, model.metadata],
	);
	const packagePreviewFamily = getFontPreviewFamily(
		model.metadata,
		Boolean(model.variable),
	);
	const subset = hasFeatureOverrides(featureTags, featureValues)
		? undefined
		: specimenSubset(activeSource, activeText);
	const family = activeSource
		? getRegistrySourcePreviewFamily(activeSource, subset)
		: packagePreviewFamily;
	// A variable face loads once. Its displayed weight follows the slider directly.
	const weight =
		activeSource?.type === 'variable' ? undefined : typography.weight;
	const style = typography.italic ? 'italic' : 'normal';
	const face = useMemo(
		() => ({
			id: model.metadata.id,
			family,
			source: activeSource,
			subset,
			weights: weight === undefined ? undefined : [weight],
			style,
		}),
		[model.metadata.id, family, activeSource, subset, weight, style],
	);
	const [attempt, setAttempt] = useState(0);
	const comparison = useMemo(
		() =>
			mode === 'compare' &&
			activeSource?.type === 'static' &&
			availableWeights.length > 1
				? getWeightPreview(model.registry, style, attempt)
				: undefined,
		[
			mode,
			activeSource,
			availableWeights.length,
			model.registry,
			style,
			attempt,
		],
	);
	const status = useFontPreview(
		comparison
			? {
					family: comparison.family,
					weights: comparison.weights,
					style,
					requireAll: true,
					text: activeText || undefined,
				}
			: { ...face, text: activeText },
	);
	const [loaded, setLoaded] = useState<typeof face>();
	useEffect(() => {
		if (!comparison && status === 'ready') {
			setLoaded(face);
		}
	}, [comparison, face, status]);

	// Keep the last face and its @font-face rule until the replacement is ready.
	const previous = loaded?.id === face.id ? loaded : undefined;
	const visible = status === 'ready' ? face : (previous ?? face);
	const fontFamily = getFontFamilyStack(
		{
			...model.metadata,
			family: comparison?.family ?? visible.family,
		},
		false,
		model.registry,
	);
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
	const mounted = useMounted();
	const pending = usePendingPreview(status);
	const previewStyle = {
		color: pending && !previous && !hasCustomText ? 'transparent' : undefined,
		'--preview-size': `${typography.size}px`,
		fontFamily,
		fontWeight: visible.weights?.[0] ?? typography.weight,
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
				? 'Edit headline text'
				: 'Edit paragraph text';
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
	const showPresets = model.familyKind !== 'symbols' && presets.length > 1;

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
					{comparison && status === 'unavailable' && (
						<Feedback
							role="alert"
							retry={() => setAttempt((current) => current + 1)}
						>
							Couldn’t load the font weights.
						</Feedback>
					)}
					{mode === 'waterfall' ? (
						<div className={classes.waterfall}>
							{sizes.map((previewSize, index) => (
								<div key={previewSize}>
									<span>{previewSize}</span>
									<SpecimenEditor
										id={index === 0 ? textInputId : undefined}
										label={`Waterfall text at ${previewSize} pixels`}
										style={{ ...previewStyle, fontSize: previewSize }}
										value={activeText}
										onChange={setActiveText}
									/>
								</div>
							))}
						</div>
					) : (
						<Skeleton
							name="font-detail-weight-strip"
							loading={status === 'loading' && (!!comparison || !previous)}
							className={classes.compareSkeleton}
						>
							<div className={classes.compareGrid}>
								{(comparison?.weights ?? availableWeights).map(
									(value, index) => (
										<div key={value}>
											<span>
												{fontWeightNames[value] ?? 'Weight'} {value}
											</span>
											<SpecimenEditor
												id={index === 0 ? textInputId : undefined}
												label={`Comparison text at weight ${value}`}
												value={activeText}
												onChange={setActiveText}
												style={{
													...previewStyle,
													fontWeight: value,
													fontSize: typography.size,
												}}
											/>
										</div>
									),
								)}
							</div>
						</Skeleton>
					)}
					<PreviewCoverage />
				</div>
			);
		}

		return (
			<div className={classes.canvasField} data-mode={mode}>
				<textarea
					id={textInputId}
					data-initial-headline={
						(!mounted &&
							mode === 'headline' &&
							model.familyKind !== 'symbols') ||
						undefined
					}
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
			{comparison && <style>{comparison.css}</style>}
			{!activeSource && (
				<link rel="stylesheet" href={model.previewStylesheet} />
			)}
			{!comparison &&
				(visible.family === family ? [face] : [visible, face]).map(
					({ family, source, subset }) =>
						source && (
							<PreviewFont key={family} source={source} subset={subset} />
						),
				)}
			{mode !== 'compare' && (mode !== 'waterfall' || showPresets) && (
				<div className={classes.editorHeader}>
					{showPresets && (
						<fieldset className={classes.stylePresets}>
							<VisuallyHidden component="legend">Try a style</VisuallyHidden>
							{presets.map(({ style, weight }) => {
								const italic = style === 'italic';
								return (
									<button
										key={`${style}-${weight}`}
										type="button"
										aria-pressed={
											typography.weight === weight &&
											typography.italic === italic
										}
										onClick={() =>
											updateCurrentTypography(model, { weight, italic })
										}
									>
										{italic ? 'Italic' : fontWeightNames[weight]}
									</button>
								);
							})}
						</fieldset>
					)}
					{mode !== 'waterfall' && (
						<label htmlFor={textInputId}>{editorLabel}</label>
					)}
					{model.familyKind !== 'symbols' && mode !== 'waterfall' && (
						<CopyAction inline value={styleCSS} label="Copy CSS" />
					)}
				</div>
			)}
			<div
				className={classes.canvasFrame}
				data-preview-family={model.metadata.id}
			>
				{content}
			</div>
		</>
	);
});

export { PreviewCanvas, PreviewToolbar };
