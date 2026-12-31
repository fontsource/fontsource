import { observer, useValue } from '@legendapp/state/react';
import { useMounted } from '@mantine/hooks';
import { IconAdjustmentsHorizontal } from '@tabler/icons-react';
import { type CSSProperties, useEffect, useMemo, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router';

import { LanguagePicker } from '@/components/LanguagePicker';
import { Skeleton } from '@/components/Skeleton';
import { PreviewSamples } from '@/design-system/controls/PreviewSamples';
import { SegmentedField } from '@/design-system/controls/SegmentedField';
import { SpecimenEditor } from '@/design-system/controls/SpecimenEditor';
import { Feedback } from '@/design-system/patterns/Feedback';
import { useFontPreview, usePendingPreview } from '@/hooks/useFontPreview';
import { fontWeightNames } from '@/utils/font-labels';
import {
	getFontFamilyStack,
	getFontPreviewFamily,
	getPreviewLanguageTag,
	getWeightPreview,
	previewDisplay,
	specimenFaces,
	specimenSettings,
} from '@/utils/font-preview';
import { getRecommendedPreviewLanguage } from '@/utils/language/language';
import type { PreviewMode } from '@/utils/preview-defaults';
import { previewSessionKey, rememberPreview } from '@/utils/preview-handoff';
import { usesNameLigatures } from '@/utils/registry';
import classes from './FamilyPreview.module.css';
import { usePreviewEditor } from './FamilyPreviewContext';
import { PreviewCoverage } from './FamilyPreviewCoverage';
import {
	getActiveCapabilities,
	getActiveFeatureValues,
	getActivePreviewText,
	getActiveSource,
	getAvailableWeights,
	getSelectedLanguage,
	getVerifiedLanguages,
	modeLabels,
} from './FamilyPreviewState';
import { buildFamilyUsageCSS } from './family-use-css';
import { PreviewFont } from './PreviewFont';

function usePreviewSelection() {
	const model = usePreviewEditor();
	const selectedLanguage = useValue(() => getSelectedLanguage(model));
	const hasCustomText = useValue(() => model.state$.customText.get() !== null);
	return { selectedLanguage, hasCustomText };
}

function usePreviewLanguage() {
	const model = usePreviewEditor();
	const { selectedLanguage, hasCustomText } = usePreviewSelection();
	const sampleOverride = useValue(model.state$.sampleOverride);
	if (hasCustomText && (sampleOverride || !selectedLanguage)) {
		return {
			hasCustomText,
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
		previewDirection,
		previewLanguage: getPreviewLanguageTag(sampleLanguage),
	};
}

function FamilySamples() {
	const { state$ } = usePreviewEditor();
	const sample = useValue(() => {
		const text = state$.customText.get();
		if (text === null) {
			return undefined;
		}
		return state$.sampleOverride.get() ? text : null;
	});
	return (
		<PreviewSamples
			value={sample}
			onChange={(sample) =>
				state$.assign({
					customText: sample ?? null,
					sampleOverride: sample !== undefined,
				})
			}
		/>
	);
}

const PreviewToolbar = observer(() => {
	const model = usePreviewEditor();
	const [searchParams, setSearchParams] = useSearchParams();
	const { mode } = model;
	const location = useLocation();
	const requestedMode = searchParams.get('view');
	const capabilities = useValue(() => getActiveCapabilities(model));
	const { languages, status } = useValue(model.state$.catalog);
	const verifiedLanguages = useMemo(
		() => getVerifiedLanguages(languages, capabilities),
		[languages, capabilities],
	);
	const { selectedLanguage, hasCustomText } = usePreviewSelection();
	const isSymbols = model.familyKind === 'symbols';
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
	useEffect(() => {
		if (import.meta.env.DEV && requestedMode === 'headline') {
			model.state$.modeSelected.set(true);
		}
	}, [model.state$, requestedMode]);
	const selectMode = (nextMode: PreviewMode) => {
		if (nextMode === mode) {
			return;
		}
		if (import.meta.env.DEV) {
			model.state$.modeSelected.set(true);
		}
		const next = new URLSearchParams(searchParams);
		if (nextMode === 'headline') {
			next.delete('view');
		} else {
			next.set('view', nextMode);
		}
		setSearchParams(next, {
			state: import.meta.env.DEV
				? { ...location.state, previewKey: previewSessionKey(location) }
				: undefined,
			defaultShouldRevalidate: false,
			preventScrollReset: true,
		});
	};
	const selectLanguage = (languageId: string) => {
		model.state$.assign({
			selectedLanguageId: languageId,
			customText: null,
			sampleOverride: false,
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
			{!isSymbols && (
				<SegmentedField
					density="compact"
					className={classes.modeChooser}
					aria-label="Preview view"
					value={mode}
					data={modeLabels}
					onChange={selectMode}
				/>
			)}
			<div
				className={classes.toolbarActions}
				data-samples={!isSymbols || undefined}
			>
				<div className={classes.languageControl}>
					<LanguagePicker
						preview={{
							label: hasCustomText ? 'Custom text' : languageLabel,
							primaryLanguage: model.registry.primaryLanguage,
							load: model.languageCatalog ? loadLanguages : undefined,
							status,
						}}
						languages={isSymbols ? [] : verifiedLanguages}
						selected={hasCustomText ? [] : [selectedLanguage?.id ?? '']}
						refine={selectLanguage}
					/>
				</div>
				{!isSymbols && <FamilySamples />}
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

function PreviewLoadFeedback({
	status,
	attempt,
	comparison,
	subset,
	retry,
}: {
	status: ReturnType<typeof useFontPreview>;
	attempt: number;
	comparison: boolean;
	subset: boolean;
	retry: () => void;
}) {
	if (status === 'loading' && attempt > 0) {
		return <Feedback>Loading preview…</Feedback>;
	}
	if (status !== 'unavailable') {
		return null;
	}
	const message = comparison
		? 'Couldn’t load the font weights.'
		: subset
			? 'The full font couldn’t load. Some features may be unavailable.'
			: 'Couldn’t load the preview font. Showing a system font instead.';
	return (
		<Feedback role="alert" retry={retry}>
			{message}
		</Feedback>
	);
}

function usePreviewRetry(
	baseFamily: string,
	comparison: boolean,
	weightFamily: string,
) {
	const request = comparison ? weightFamily : baseFamily;
	const [last, setLast] = useState<{ request: string; attempt: number }>();
	const attempt = last?.request === request ? last.attempt : 0;
	return {
		family: attempt ? `${baseFamily} Retry ${attempt}` : baseFamily,
		attempt,
		retry: () => setLast({ request, attempt: attempt + 1 }),
	};
}

const PreviewCanvas = observer(() => {
	const model = usePreviewEditor();
	const { mode } = model;
	const modeSelected = useValue(model.state$.modeSelected);
	const activeText = useValue(() => getActivePreviewText(model));
	const selectedLanguageId = useValue(model.state$.selectedLanguageId);
	const customText = useValue(model.state$.customText);
	const sampleOverride = useValue(model.state$.sampleOverride);
	const typography = useValue(model.state$.typographyByMode[mode]);
	const axisValues = useValue(model.state$.axisValues);
	const { values: features, changed: hasFeatureOverrides } = useValue(() =>
		getActiveFeatureValues(model),
	);
	const { hasCustomText, previewLanguage, previewDirection } =
		usePreviewLanguage();
	const activeSource = useValue(() => getActiveSource(model));
	const availableWeights = getAvailableWeights(model.metadata.weights);
	const packagePreviewFamily = getFontPreviewFamily(
		model.metadata,
		Boolean(model.variable),
	);
	const {
		family: baseFamily,
		subset,
		fallback,
	} = specimenFaces(
		activeSource,
		activeText,
		hasFeatureOverrides,
		packagePreviewFamily,
	);
	// A variable face loads once. Its displayed weight follows the slider directly.
	const weight =
		activeSource?.type === 'variable' ? undefined : typography.weight;
	const style = typography.italic ? 'italic' : 'normal';
	const compareWeights =
		mode === 'compare' &&
		activeSource?.type === 'static' &&
		availableWeights.length > 1;
	const { family, attempt, retry } = usePreviewRetry(
		baseFamily,
		compareWeights,
		`${model.metadata.id} weights ${style}`,
	);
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
	const comparison = useMemo(
		() =>
			compareWeights
				? getWeightPreview(model.registry, style, attempt)
				: undefined,
		[compareWeights, model.registry, style, attempt],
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
			: {
					...face,
					text: activeText,
					requireAll: Boolean(activeSource),
				},
	);
	const [loaded, setLoaded] = useState<typeof face>();
	useEffect(() => {
		if (!comparison && status === 'ready') {
			setLoaded(face);
		}
	}, [comparison, face, status]);

	// Keep the matching subset visible while the full feature font loads,
	// including retries. Never reuse it for text outside its coverage.
	const previous =
		status === 'loading' &&
		loaded?.id === face.id &&
		(!loaded.subset || fallback || subset)
			? loaded
			: undefined;
	const visible =
		!comparison && status !== 'ready' && fallback
			? { ...face, ...fallback }
			: (previous ?? face);
	const fontFamily = getFontFamilyStack(
		{
			...model.metadata,
			family: comparison?.family ?? visible.family,
		},
		false,
		status !== 'ready' && !previous
			? { previewContext: { fallbackFamilies: ['system-ui'] } }
			: model.registry,
	);
	const hasNamedLigatures = usesNameLigatures(model.registry);
	const renderedFeatures = hasNamedLigatures
		? { liga: true, ...features }
		: features;
	const variationAxes =
		activeSource?.type === 'variable' &&
		activeSource.axes.some((axis) => axis.tag === 'ital')
			? { ...axisValues, ital: Number(typography.italic) }
			: axisValues;
	const {
		fontVariationSettings: variationSettings,
		fontFeatureSettings: featureSettings,
	} = specimenSettings(variationAxes, renderedFeatures);
	const mounted = useMounted();
	// A retry already has readable text. Keep it visible until CSS swaps in the font.
	const mask = attempt === 0 && (Boolean(comparison) || visible === face);
	const pending = usePendingPreview(status);
	const previewStyle: CSSProperties & { '--preview-size': string } = {
		color: pending && mask && !hasCustomText ? 'transparent' : undefined,
		'--preview-size': `${typography.size}px`,
		fontFamily,
		fontWeight: visible.weights?.[0] ?? typography.weight,
		fontStyle: visible.style,
		letterSpacing: `${typography.tracking}px`,
		lineHeight: typography.lineHeight,
		textAlign: typography.alignment,
		fontFeatureSettings: featureSettings || undefined,
		fontVariationSettings: variationSettings || undefined,
	};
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
	const key = previewSessionKey(useLocation());
	useEffect(() => {
		if (model.familyKind === 'symbols') {
			return;
		}
		const familyId = model.metadata.id;
		const editor = import.meta.env.DEV
			? {
					mode,
					modeSelected,
					selectedLanguageId,
					customText,
					sampleOverride,
					axisValues,
					featureValues: model.state$.featureValues.peek(),
					typographyByMode: model.state$.typographyByMode.peek(),
				}
			: undefined;
		if (!activeSource || mode === 'compare') {
			// Compare has an editor draft but no single face to send to the optimizer.
			if (editor) {
				rememberPreview({ key, familyId, editor });
			}
			return;
		}
		rememberPreview({
			key,
			familyId,
			editor,
			sourceHash: activeSource.sha256,
			styleCSS,
			preview: {
				text: activeText,
				size: typography.size,
				tracking: typography.tracking,
				alignment: typography.alignment,
				lineHeight: typography.lineHeight,
				axes: { ...variationAxes, wght: typography.weight },
				features,
			},
		});
	}, [
		activeSource,
		mode,
		modeSelected,
		model.familyKind,
		model.state$,
		customText,
		sampleOverride,
		selectedLanguageId,
		axisValues,
		model.metadata.id,
		key,
		activeText,
		typography,
		variationAxes,
		features,
		styleCSS,
	]);

	const isDerivedMode = mode === 'waterfall' || mode === 'compare';
	const content = (() => {
		if (isDerivedMode) {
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
									<SpecimenEditor
										id={index === 0 ? textInputId : undefined}
										label={`Waterfall text at ${previewSize} pixels`}
										dir={previewDirection}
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
							loading={status === 'loading' && mask}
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
												dir={previewDirection}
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
							<PreviewFont
								key={family}
								display={previewDisplay(attempt)}
								family={family}
								source={source}
								subset={subset}
							/>
						),
				)}
			<PreviewLoadFeedback
				status={status}
				comparison={Boolean(comparison)}
				attempt={attempt}
				subset={Boolean(fallback)}
				retry={retry}
			/>
			{!isDerivedMode && (
				<label className={classes.editorLabel} htmlFor={textInputId}>
					{editorLabel}
				</label>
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
