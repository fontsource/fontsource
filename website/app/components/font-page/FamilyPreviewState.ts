import type {
	GetSourceCapabilitiesResponse,
	GetVariableFontResponse,
	ListAxesResponse,
	ListLanguagesResponse,
} from '@fontsource-utils/api';
import type { ObservableObject } from '@legendapp/state';

import { getAxisLabel } from '@/utils/font-labels';
import type { FontPageMetadata } from '@/utils/font-package';
import { selectRegistryPreviewSource } from '@/utils/font-preview';
import { getFontDisplayName } from '@/utils/font-summary';
import { getSupportedRegistryPreviewText } from '@/utils/language/language';
import {
	type PreviewMode,
	previewModeOptions,
	sampleLengths,
} from '@/utils/preview-defaults';
import {
	enabledByDefaultFeatureTags,
	getCharacterCoverage,
	getPreviewFeatureTags,
	getRegistryFamilyKind,
	getSupportedPreviewFallback,
	isLanguageSampleSupported,
	type RegistryFamily,
	type RegistrySource,
} from '@/utils/registry';

type PreviewAlignment = 'start' | 'center' | 'end';
type PreviewInspectorSection = 'typography' | 'axes' | 'features';

interface PreviewTypography {
	// Explicitly returning to the initial weight is different from never choosing one.
	weightSelected?: boolean;
	size: number;
	weight: number;
	italic: boolean;
	tracking: number;
	lineHeight: number;
	alignment: PreviewAlignment;
}

type PreviewTypographyByMode = Record<PreviewMode, PreviewTypography>;

interface PreviewAxis {
	tag: string;
	name: string;
	description?: string;
	min: number;
	max: number;
	default: number;
	step: number;
}

interface PreviewEditorValue {
	modeSelected?: boolean;
	customText: string | null;
	// Keep generic samples in automatic direction even after edits.
	sampleOverride: boolean;
	typographyByMode: PreviewTypographyByMode;
	selectedLanguageId: string;
	axisQuery: string;
	featureQuery: string;
	inspectorOpened: boolean;
	inspectorSection: PreviewInspectorSection;
	capabilitiesBySource: Record<string, GetSourceCapabilitiesResponse | null>;
	catalog: {
		languages: ListLanguagesResponse;
		status: 'idle' | 'loading' | 'failed' | 'ready';
	};
	axisValues: Record<string, number>;
	featureValues: Record<string, boolean>;
}

type PreviewEditorState = ObservableObject<PreviewEditorValue>;

interface PreviewEditorProps {
	metadata: FontPageMetadata;
	previewStylesheet: string;
	subsetText: string;
	variable?: GetVariableFontResponse;
	registry: RegistryFamily;
	languages: ListLanguagesResponse;
	languageCatalog?: { varyingRange?: string };
	axisRegistry?: ListAxesResponse;
	capabilities: GetSourceCapabilitiesResponse;
	capabilitySource: RegistrySource;
	symbolNames?: string[];
}

interface PreviewEditorModel extends PreviewEditorProps {
	mode: PreviewMode;
	state$: PreviewEditorState;
	familyKind: ReturnType<typeof getRegistryFamilyKind>;
	initialTypography: PreviewTypographyByMode;
}

const modeLabels = previewModeOptions;
const previewMode = (
	kind: PreviewEditorModel['familyKind'],
	view: string | null,
) =>
	kind === 'symbols'
		? 'headline'
		: (modeLabels.find(({ value }) => value === view)?.value ?? 'headline');

const clamp = (value: number, min: number, max: number) =>
	Math.min(max, Math.max(min, value));

const getAvailableWeights = (weights: number[]) =>
	weights.length > 0 ? weights : [400];

const nearestWeight = (weights: number[], target: number) =>
	weights.reduce((closest, weight) =>
		Math.abs(weight - target) < Math.abs(closest - target) ? weight : closest,
	);

const typographyMatches = (
	current: PreviewTypography,
	initial: PreviewTypography,
) =>
	current.size === initial.size &&
	current.weight === initial.weight &&
	!current.weightSelected &&
	current.italic === initial.italic &&
	current.tracking === initial.tracking &&
	current.lineHeight === initial.lineHeight &&
	current.alignment === initial.alignment;

const summarizeDescription = (value?: string) => {
	const description = value?.trim();
	if (!description) {
		return;
	}
	return description.match(/^.*?[.!?](?:\s|$)/u)?.[0].trim() ?? description;
};

const getSelectedLanguage = (model: PreviewEditorModel) => {
	const id = model.state$.selectedLanguageId.get();
	if (!id) {
		return;
	}
	return model.state$.catalog.languages
		.get()
		.find((language) => language.id === id);
};

const getActivePreviewText = (model: PreviewEditorModel) => {
	const customText = model.state$.customText.get();
	if (customText !== null) {
		return customText;
	}
	const { mode } = model;
	const language = getSelectedLanguage(model);
	const length = sampleLengths[mode];
	if (model.familyKind === 'symbols' && !model.registry.sampleText) {
		return getSupportedPreviewFallback(
			getFontDisplayName(model.metadata, model.registry),
			getCharacterCoverage(model.capabilities),
		);
	}
	return getSupportedRegistryPreviewText(
		{
			...model.registry,
			...model.metadata,
			subsetText: model.subsetText,
			sampleText: language?.sampleText ?? model.registry.sampleText,
		},
		length,
		model.languages,
		getActiveCapabilities(model) ?? model.capabilities,
	);
};

const getVerifiedLanguages = (
	languages?: ListLanguagesResponse,
	capabilities?: GetSourceCapabilitiesResponse,
) => {
	if (!languages || !capabilities) {
		return [];
	}
	const coverage = getCharacterCoverage(capabilities);
	return languages.filter((language) =>
		isLanguageSampleSupported(language, coverage),
	);
};

const getPreviewAxes = (
	source: RegistrySource | undefined,
	variable: GetVariableFontResponse | undefined,
	axisRegistry: ListAxesResponse | undefined,
): PreviewAxis[] => {
	const sourceAxes = source?.type === 'variable' ? source.axes : [];
	const axes = sourceAxes.length
		? sourceAxes
		: Object.entries(variable?.axes ?? {}).map(([tag, range]) => ({
				tag,
				min: Number(range.min),
				max: Number(range.max),
				default: Number(range.default),
			}));

	return axes.map((axis) => {
		const packageStep = Number(variable?.axes[axis.tag]?.step);
		const precision = axisRegistry?.[axis.tag]?.precision ?? 0;
		return {
			...axis,
			name: axisRegistry?.[axis.tag]?.name ?? getAxisLabel(axis.tag),
			description: summarizeDescription(axisRegistry?.[axis.tag]?.description),
			step: packageStep > 0 ? packageStep : 10 ** -precision,
		};
	});
};

const createPreviewEditorSetup = ({
	metadata,
	variable,
	registry,
	axisRegistry,
	capabilities,
	capabilitySource,
	languages,
	languageCatalog,
}: PreviewEditorProps) => {
	const familyKind = getRegistryFamilyKind(registry);
	const initialSourceAxes = getPreviewAxes(
		capabilitySource,
		variable,
		axisRegistry,
	);
	const { axis, available, min, max } = getWeightRange(
		initialSourceAxes,
		metadata.weights,
	);
	const initialWeight = (target: number) =>
		axis ? clamp(target, min, max) : nearestWeight(available, target);
	const regularWeight = initialWeight(400);
	const headline: PreviewTypography = {
		size: 72,
		weight: initialWeight(600),
		italic: false,
		tracking: 0,
		lineHeight: 1.15,
		alignment: 'start',
	};
	const initialTypography: PreviewTypographyByMode = {
		headline,
		paragraph: {
			...headline,
			size: 24,
			weight: regularWeight,
			lineHeight: 1.6,
		},
		waterfall: { ...headline },
		compare: { ...headline, size: 32, weight: regularWeight },
	};
	const editorValue: PreviewEditorValue = {
		customText: null,
		sampleOverride: false,
		typographyByMode: structuredClone(initialTypography),
		selectedLanguageId: '',
		axisQuery: '',
		featureQuery: '',
		inspectorOpened: false,
		inspectorSection: 'typography',
		capabilitiesBySource: { [capabilitySource.sha256]: capabilities },
		catalog: { languages, status: languageCatalog ? 'idle' : 'ready' },
		axisValues: defaultAxisValues(initialSourceAxes.filter(isAdjustableAxis)),
		featureValues: {},
	};

	return { editorValue, familyKind, initialTypography };
};

const getActiveSource = (model: PreviewEditorModel) => {
	const { mode } = model;
	const italic = model.state$.typographyByMode[mode].italic.get();
	// Compare has no selected weight; capabilities use its default reference weight.
	const weight =
		mode === 'compare'
			? model.initialTypography.compare.weight
			: model.state$.typographyByMode[mode].weight.get();
	return selectRegistryPreviewSource(model.registry, {
		variableAvailable: Boolean(model.variable),
		style: italic ? 'italic' : 'normal',
		weight,
	});
};

const readCapabilities = (model: PreviewEditorModel) => {
	const source = getActiveSource(model);
	return source
		? model.state$.capabilitiesBySource.get()[source.sha256]
		: model.capabilities;
};

const getActiveCapabilities = (model: PreviewEditorModel) =>
	readCapabilities(model) ?? undefined;

function getWeightRange(axes: PreviewAxis[], weights: number[]) {
	const axis = axes.find(({ tag }) => tag === 'wght');
	const available = getAvailableWeights(weights);
	return {
		axis,
		available,
		min: axis?.min ?? Math.min(...available),
		max: axis?.max ?? Math.max(...available),
	};
}

const getActiveAxes = (model: PreviewEditorModel) =>
	getPreviewAxes(getActiveSource(model), model.variable, model.axisRegistry);

const isAdjustableAxis = (axis: PreviewAxis) =>
	axis.tag !== 'wght' && axis.tag !== 'ital';

const getAdjustableAxes = (model: PreviewEditorModel) =>
	getActiveAxes(model).filter(isAdjustableAxis);

function getActiveFeatures(model: PreviewEditorModel) {
	if (model.familyKind === 'symbols') {
		return { tags: [], status: 'ready' };
	}
	const capabilities = readCapabilities(model);
	return {
		tags: getPreviewFeatureTags(capabilities ?? undefined),
		status:
			capabilities === undefined
				? 'loading'
				: capabilities === null
					? 'failed'
					: 'ready',
	};
}

function retryFeatures(model: PreviewEditorModel) {
	const source = getActiveSource(model);
	if (source) {
		model.state$.capabilitiesBySource[source.sha256].delete();
	}
}

const defaultAxisValues = (axes: PreviewAxis[]) =>
	Object.fromEntries(axes.map((axis) => [axis.tag, axis.default]));

const featureValuesFor = (
	tags: string[],
	overrides: Record<string, boolean> = {},
) =>
	Object.fromEntries(
		tags.map((tag) => [
			tag,
			overrides[tag] ?? enabledByDefaultFeatureTags.has(tag),
		]),
	);

function getActiveFeatureValues(model: PreviewEditorModel) {
	const { tags, status } = getActiveFeatures(model);
	const values = featureValuesFor(tags, model.state$.featureValues.get());
	// Reset and subset selection must agree about which features changed.
	const changed = tags.some(
		(tag) => values[tag] !== enabledByDefaultFeatureTags.has(tag),
	);
	return { tags, status, values, changed };
}

const updateCurrentTypography = (
	model: PreviewEditorModel,
	values: Partial<PreviewTypography>,
) => {
	const mode = model.mode;
	model.state$.typographyByMode[mode].assign(
		import.meta.env.DEV && values.weight !== undefined
			? { ...values, weightSelected: true }
			: values,
	);
};

const resetCurrentTypography = (model: PreviewEditorModel) => {
	const { mode } = model;
	model.state$.typographyByMode[mode].set({ ...model.initialTypography[mode] });
};

const resetAxes = (model: PreviewEditorModel) => {
	model.state$.axisValues.set(defaultAxisValues(getAdjustableAxes(model)));
};

const resetFeatures = (model: PreviewEditorModel) => {
	model.state$.featureValues.assign(
		featureValuesFor(getActiveFeatures(model).tags),
	);
};

export type PreviewDraft = Pick<
	PreviewEditorValue,
	| 'modeSelected'
	| 'customText'
	| 'sampleOverride'
	| 'selectedLanguageId'
	| 'typographyByMode'
	| 'axisValues'
	| 'featureValues'
> & { mode: PreviewMode };
export type { PreviewEditorModel, PreviewEditorProps, PreviewInspectorSection };
export {
	clamp,
	createPreviewEditorSetup,
	getActiveAxes,
	getActiveCapabilities,
	getActiveFeatures,
	getActiveFeatureValues,
	getActivePreviewText,
	getActiveSource,
	getAdjustableAxes,
	getAvailableWeights,
	getSelectedLanguage,
	getVerifiedLanguages,
	getWeightRange,
	modeLabels,
	previewMode,
	resetAxes,
	resetCurrentTypography,
	resetFeatures,
	retryFeatures,
	typographyMatches,
	updateCurrentTypography,
};
