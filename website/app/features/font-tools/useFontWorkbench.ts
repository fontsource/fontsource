import { useEffect, useEffectEvent, useRef, useState } from 'react';

import { downloadBytes, triggerBlobDownload } from '@/utils/download';
import { logger } from '@/utils/errors.client';
import {
	characterSelectionError,
	defaultOutput,
	type FontArtifact,
	type FontSourceEntry,
	type FontToolPreset,
	MAX_PROJECT_BYTES,
	selectedFormats,
} from './model';
import { useWorkbenchSession } from './useWorkbenchSession';

export function useFontWorkbench(initialPreset?: FontToolPreset) {
	const nextSourceId = useRef(0);
	const stopRequested = useRef(false);

	const {
		state,
		setInputs,
		setIsProcessing,
		setOutputs,
		setResult,
		setCharacterError,
		setProjectError,
		setProjectNotice,
		resetResults,
	} = useWorkbenchSession(initialPreset);
	const {
		sources,
		readySources,
		isProcessing,
		setPreview,
		previewText,
		single,
		preset,
		families,
		artifacts,
		output,
		isInspecting,
		changeMode,
	} = state;
	const packageOutput = preset === 'optimizer';

	const [isCreatingZip, setIsCreatingZip] = useState(false);
	const [isStopping, setIsStopping] = useState(false);
	const [progress, setProgress] = useState({ value: 0, text: '' });
	useEffect(() => {
		stopRequested.current = false;
		return () => {
			stopRequested.current = true;
		};
	}, []);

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
				'The combined file size exceeds 250 MB. Remove some files or select fewer at a time.',
			);
			return;
		}

		resetResults();
		setInputs((current) => [...current, ...entries]);
		try {
			const { inspectFiles } = await import('./processing');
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
			const jobs = await import('./processing');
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
		} catch (error) {
			if (!stopRequested.current) {
				logger.error(error, {
					operation: packageOutput ? 'optimize' : 'convert',
				});
			}
			setProjectError(
				packageOutput
					? 'Couldn’t optimize the fonts. Your files are still open. Try again.'
					: 'Couldn’t convert the fonts. Your files are still open. Try again.',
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
				new Blob([downloadBytes(artifact.data)], {
					type:
						artifact.format === 'license'
							? 'text/plain'
							: artifact.format === 'css'
								? 'text/css'
								: `font/${artifact.format}`,
				}),
			);
		} catch (error) {
			logger.error(error, { operation: 'tools-download' });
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
			const { createToolArchive } = await import('./processing');
			triggerBlobDownload(
				preset === 'converter'
					? 'fontsource-converted.zip'
					: 'fontsource-webfonts.zip',
				createToolArchive(artifacts),
			);
		} catch (error) {
			logger.error(error, { operation: 'tools-zip' });
			setProjectError(
				'The ZIP couldn’t be created. Try again or download the individual files.',
			);
		} finally {
			setIsCreatingZip(false);
		}
	};
	return {
		...state,

		isStopping,
		isCreatingZip,
		progress,
		addFiles,
		processFiles,
		stopProcessing,
		downloadArtifact,
		downloadAll,
	};
}
export type Workbench = ReturnType<typeof useFontWorkbench>;
