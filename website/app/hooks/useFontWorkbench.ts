import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';

import {
	characterSelectionError,
	defaultOutput,
	type FontArtifact,
	type FontOutputSettings,
	type FontSourceEntry,
	type FontToolPreset,
	groupFamilies,
	type InspectedSource,
	MAX_PROJECT_BYTES,
	resolvePreview,
	selectedFormats,
	type ToolPreview,
} from '@/components/tools/model';
import { triggerBlobDownload } from '@/utils/download';

const isInspected = (source: FontSourceEntry): source is InspectedSource =>
	source.inspection !== null;
const defaultOutputs = () => ({
	optimizer: defaultOutput('optimizer'),
	converter: defaultOutput('converter'),
});

export function useFontWorkbench(initialPreset?: FontToolPreset) {
	const nextSourceId = useRef(0);
	const stopRequested = useRef(false);
	const [inputs, setInputs] = useState<FontSourceEntry[]>([]);
	const [preview, setPreview] = useState<ToolPreview>({});
	const [outputs, setOutputs] = useState(defaultOutputs);
	const [preset, setPreset] = useState<FontToolPreset>(
		initialPreset ?? 'optimizer',
	);
	const [isProcessing, setIsProcessing] = useState(false);
	const [result, setResult] = useState<{
		artifacts: FontArtifact[];
		errors: Record<string, string>;
	}>();
	const [characterError, setCharacterError] = useState<string>();
	const [projectError, setProjectError] = useState<string>();
	const [projectNotice, setProjectNotice] = useState<string>();
	const [isCreatingZip, setIsCreatingZip] = useState(false);
	const [isStopping, setIsStopping] = useState(false);
	const [progress, setProgress] = useState({ value: 0, text: '' });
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
	useEffect(() => {
		stopRequested.current = false;
		return () => {
			stopRequested.current = true;
		};
	}, []);

	const readySources = useMemo(() => sources.filter(isInspected), [sources]);
	const { current, previewText, output } = resolvePreview(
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

	// Explicit entry links select a mode without discarding an active job or
	// its downloads. The generic Tools link keeps the current session as-is.
	const followEntry = useEffectEvent((entry?: FontToolPreset) => {
		const next = entry ?? (sources.length ? preset : 'optimizer');
		if (next !== preset && !isProcessing && !artifacts.length) {
			changeMode(next);
		}
	});
	useEffect(() => {
		followEntry(initialPreset);
	}, [initialPreset]);

	function editPreview(text: string) {
		setPreview((prev) => ({ ...prev, text }));
		if (output.characters.linked) {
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

	const addFiles = async (
		files: File[],
		registry?: FontSourceEntry['registry'],
		selection?: string,
	) => {
		setProjectError(undefined);
		setProjectNotice(undefined);
		const entries: FontSourceEntry[] = files.map((file) => ({
			id: nextSourceId.current++,
			file,
			registry,
			inspection: null,
		}));
		if (entries.length === 0) {
			return;
		}
		const totalBytes = [...sources, ...entries].reduce(
			(total, source) => total + source.file.size,
			0,
		);
		if (totalBytes > MAX_PROJECT_BYTES) {
			setProjectError(
				'The selected files would exceed the 250 MB batch limit. Remove some font files or choose fewer files.',
			);
			return;
		}

		resetResults();
		setInputs((current) => [...current, ...entries]);
		try {
			const { inspectFiles } = await import('@/components/tools/processing');
			await inspectFiles(
				entries,
				(source) => {
					setInputs((current) =>
						current.map((entry) => (entry.id === source.id ? source : entry)),
					);
					if (!source.inspection) {
						return;
					}
					if (registry) {
						const optimizer = defaultOutput('optimizer');
						optimizer.features = Object.entries(
							registry.preview?.features ?? {},
						)
							.filter(([, on]) => on)
							.map(([tag]) => tag);
						if (selection !== undefined) {
							optimizer.characters = {
								mode: 'text',
								text: selection,
								subsets: [],
								linked: true,
							};
						}
						setPreview({ text: selection ?? registry.preview?.text });
						setOutputs((prev) => ({ ...prev, optimizer }));
					} else if (single) {
						// A readable second font makes the subset independent of the editor.
						setOutputs((prev) => {
							const { characters } = prev.optimizer;
							if (!characters.linked) {
								return prev;
							}
							return {
								...prev,
								optimizer: {
									...prev.optimizer,
									characters: {
										...characters,
										text: previewText,
										linked: false,
									},
								},
							};
						});
					}
				},
				() => stopRequested.current,
			);
		} catch {
			setInputs((current) =>
				current.filter(
					(source) => source.inspection || !entries.includes(source),
				),
			);
			setProjectError(
				'The font tools couldn’t load. Check your connection and try again.',
			);
		}
	};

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

	const processFiles = async () => {
		if (isProcessing || isInspecting || !readySources.length) {
			return;
		}
		if (!selectedFormats(output.formats).length) {
			setProjectError('Select at least one output format.');
			return;
		}
		const problem = packageOutput && characterSelectionError(output.characters);
		if (problem) {
			setCharacterError(problem);
			return;
		}
		resetResults();
		setIsProcessing(true);
		stopRequested.current = false;
		setIsStopping(false);
		setProgress({
			value: 0,
			text: packageOutput
				? 'Preparing font families…'
				: 'Preparing font files…',
		});

		try {
			const jobs = await import('@/components/tools/processing');
			const job = {
				onProgress: setProgress,
				shouldStop: () => stopRequested.current,
			};
			const result = packageOutput
				? await jobs.runPackageBuild(families, output, job)
				: await jobs.runConversion(readySources, output, job);
			setResult({ artifacts: result.artifacts, errors: result.errors });
			if (result.stopped) {
				result.notices.push(
					`${packageOutput ? 'Optimization' : 'Conversion'} stopped after ${result.processedCount} of ${result.totalCount} ${packageOutput ? 'families' : 'fonts'}.`,
				);
			}
			setProjectNotice(result.notices.join(' ') || undefined);
		} catch {
			setProjectError(
				packageOutput
					? 'Optimization could not finish. Your font files are still available. Try again.'
					: 'Conversion could not finish. Your font files are still available. Try again.',
			);
		} finally {
			stopRequested.current = false;
			setIsStopping(false);
			setIsProcessing(false);
		}
	};
	const stopProcessing = () => {
		if (!isProcessing || isStopping) {
			return;
		}
		stopRequested.current = true;
		setIsStopping(true);
		setProgress((current) => ({
			...current,
			text: packageOutput
				? 'Finishing active families before stopping…'
				: 'Finishing active fonts before stopping…',
		}));
	};

	const downloadArtifact = (artifact: FontArtifact) => {
		setProjectError(undefined);
		try {
			triggerBlobDownload(
				artifact.filename.split('/').pop() ?? artifact.filename,
				new Blob([artifact.data as BlobPart], {
					type:
						artifact.format === 'license'
							? 'text/plain'
							: artifact.format === 'css'
								? 'text/css'
								: `font/${artifact.format}`,
				}),
			);
		} catch {
			setProjectError(`Download failed for ${artifact.filename}. Try again.`);
		}
	};

	const downloadAll = async () => {
		if (!artifacts.length || isCreatingZip) {
			return;
		}
		setIsCreatingZip(true);
		setProjectError(undefined);
		try {
			const { createToolArchive } = await import(
				'@/components/tools/processing'
			);
			triggerBlobDownload(
				preset === 'converter'
					? 'fontsource-converted.zip'
					: 'fontsource-webfonts.zip',
				createToolArchive(artifacts),
			);
		} catch {
			setProjectError(
				'The ZIP couldn’t be created. Try again or download the individual files.',
			);
		} finally {
			setIsCreatingZip(false);
		}
	};
	return {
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
		hasResults: artifacts.length > 0 && !isProcessing,
		output,
		updateOutput,
		familyErrors: packageOutput ? (result?.errors ?? {}) : {},
		projectError,
		characterError,
		projectNotice,
		isInspecting,
		isProcessing,
		isStopping,
		isCreatingZip,
		progress,
		addFiles,
		rejectFiles,
		removeSource,
		clearAll,
		processFiles,
		stopProcessing,
		downloadArtifact,
		downloadAll,
	};
}
export type Workbench = ReturnType<typeof useFontWorkbench>;
