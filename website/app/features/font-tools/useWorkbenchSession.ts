import { useMemo, useState } from 'react';

import {
	defaultOutput,
	type FontArtifact,
	type FontOutputSettings,
	type FontSourceEntry,
	type FontToolPreset,
	groupFamilies,
	type InspectedSource,
	resolvePreview,
	type ToolPreview,
} from './model';

const isInspected = (source: FontSourceEntry): source is InspectedSource =>
	source.inspection !== null;
const defaultOutputs = (optimizer = defaultOutput('optimizer')) => ({
	optimizer,
	converter: defaultOutput('converter'),
});

interface ExportResult {
	artifacts: FontArtifact[];
	errors: Record<string, string>;
}

interface InitialSession {
	sources?: FontSourceEntry[];
	preview?: ToolPreview;
	optimizer?: FontOutputSettings;
	result?: ExportResult;
	processing?: boolean;
}

export function useWorkbenchSession(
	initialPreset?: FontToolPreset,
	initial: InitialSession = {},
) {
	const [isProcessing, setIsProcessing] = useState(initial.processing ?? false);
	const [inputs, setInputs] = useState<FontSourceEntry[]>(
		initial.sources ?? [],
	);
	const [preview, setPreview] = useState<ToolPreview>(initial.preview ?? {});
	const [outputs, setOutputs] = useState(() =>
		defaultOutputs(initial.optimizer),
	);
	const [preset, setPreset] = useState<FontToolPreset>(
		initialPreset ?? 'optimizer',
	);
	const [result, setResult] = useState<ExportResult | undefined>(
		initial.result,
	);
	const [characterError, setCharacterError] = useState<string>();
	const [projectError, setProjectError] = useState<string>();
	const [projectNotice, setProjectNotice] = useState<string>();
	const packageOutput = preset === 'optimizer';
	const artifacts = result?.artifacts ?? [];
	// A conversion failure belongs to that export, not to the source inspection.
	const sources = useMemo(() => {
		if (!result || packageOutput) {
			return inputs;
		}
		return inputs.map((source) =>
			result.errors[source.id]
				? { ...source, error: result.errors[source.id] }
				: source,
		);
	}, [inputs, result, packageOutput]);
	const readySources = useMemo(() => sources.filter(isInspected), [sources]);
	const { current, defaultText, previewText, output } = resolvePreview(
		readySources,
		preview,
		outputs[preset],
	);
	const single = readySources.length === 1 ? readySources[0] : undefined;
	const weightAxis = single?.inspection.axes.find(
		(axis) => axis.tag === 'wght',
	);
	const fixedWeight = weightAxis ? output.fixedWeight : undefined;
	const families = useMemo(() => groupFamilies(readySources), [readySources]);
	const isInspecting = sources.some(
		(source) => !source.inspection && !source.error,
	);
	const resetResults = () => {
		setCharacterError(undefined);
		setResult(undefined);
		setProjectError(undefined);
		setProjectNotice(undefined);
	};

	const updateOutput = (next: FontOutputSettings) => {
		setOutputs((current) => ({ ...current, [preset]: next }));
		resetResults();
	};

	function changeMode(mode: FontToolPreset) {
		resetResults();
		setPreset(mode);
	}

	function editPreview(text: string | undefined) {
		setPreview((prev) => ({ ...prev, text }));
		if (output.characters.linked && (text ?? defaultText) !== previewText) {
			resetResults();
		}
	}
	function selectCharacters(text: string) {
		setPreview((prev) => ({ ...prev, text }));
		setOutputs((prev) => ({
			...prev,
			optimizer: {
				...prev.optimizer,
				characters: {
					mode: 'text',
					text,
					subsets: [],
					linked: Boolean(single),
				},
			},
		}));
		changeMode('optimizer');
	}

	function clearAll() {
		resetResults();
		setInputs([]);
		setPreset(initialPreset ?? 'optimizer');
		setPreview({});
		setOutputs(defaultOutputs());
	}

	function removeSource(id: number) {
		if (sources.length === 1) {
			clearAll();
			return;
		}
		const source = sources.find((item) => item.id === id);
		resetResults();
		setInputs((current) => current.filter((entry) => entry.id !== id));
		if (source?.inspection) {
			if (id === current?.id) {
				setPreview({});
			}
			if (id === readySources[0]?.id) {
				setOutputs((prev) => ({
					...prev,
					optimizer: single
						? defaultOutput('optimizer')
						: {
								...prev.optimizer,
								fixedWeight: undefined,
								features: undefined,
							},
				}));
			}
		}
	}
	const rejectFiles = () => {
		setProjectNotice(undefined);
		setProjectError(
			'Some files were not added. Choose TTF, OTF, WOFF, or WOFF2 files, and keep the batch under 250 MB.',
		);
	};

	return {
		state: {
			isProcessing,
			hasResults: artifacts.length > 0 && !isProcessing,
			sources,
			readySources,
			current,
			previewText,
			single,
			fixedWeight,
			weightAxis,
			preview,
			setPreview,
			editPreview,
			selectCharacters,
			changeMode,
			preset,
			families,
			artifacts,
			output,
			updateOutput,
			familyErrors: packageOutput ? (result?.errors ?? {}) : {},
			projectError,
			characterError,
			projectNotice,
			isInspecting,
			rejectFiles,
			removeSource,
			clearAll,
		},
		setInputs,
		setIsProcessing,
		setOutputs,
		setResult,
		setCharacterError,
		setProjectError,
		setProjectNotice,
		resetResults,
	};
}
