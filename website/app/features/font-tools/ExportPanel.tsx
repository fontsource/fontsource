import {
	Alert,
	Button,
	Progress,
	Stack,
	Text,
	VisuallyHidden,
} from '@mantine/core';
import { IconPlayerStop } from '@tabler/icons-react';
import { type ComponentProps, useEffect, useRef } from 'react';

import classes from './FontWorkbench.module.css';
import { FormatSelector } from './FormatSelector';
import { selectedFormats } from './model';
import { Proof } from './Proof';
import { ResultsTable } from './ResultsTable';
import type { Workbench } from './useFontWorkbench';
import { formatFileSize } from './utils';
import { WebfontOptions } from './WebfontOptions';

function savings(input: number, output: number) {
	const percent = (1 - output / input) * 100;
	if (percent > 99) {
		return 'Over 99% smaller';
	}
	if (percent > 1) {
		return `${Math.round(percent)}% smaller`;
	}
	return percent >= -1 ? 'About the same size' : 'Larger as WOFF2';
}

function DownloadResults({
	workbench,
}: {
	workbench: Pick<
		Workbench,
		| 'artifacts'
		| 'families'
		| 'single'
		| 'preset'
		| 'output'
		| 'downloadArtifact'
		| 'downloadAll'
		| 'isCreatingZip'
	>;
}) {
	const { artifacts, families, single, preset, output } = workbench;
	const resultsRef = useRef<HTMLElement>(null);
	useEffect(() => {
		resultsRef.current?.focus({ preventScroll: true });
		resultsRef.current?.scrollIntoView({
			block: 'nearest',
			behavior: 'instant',
		});
	}, []);
	const converted = preset === 'converter';
	const woff2 = artifacts.find((item) => item.format === 'woff2');
	const familyIds = new Set(artifacts.map((item) => item.familyId));
	const input = families
		.filter((family) => familyIds.has(family.id))
		.flatMap((f) => f.sources)
		.reduce((total, source) => total + source.file.size, 0);
	const size = artifacts
		.filter((item) => item.format === 'woff2')
		.reduce((total, item) => total + item.data.byteLength, 0);
	const onlyFile =
		converted && artifacts.length === 1 ? artifacts[0] : undefined;
	const title = converted ? 'Conversion complete' : savings(input, size);
	const description = onlyFile
		? `${onlyFile.filename} · ${formatFileSize(onlyFile.data.byteLength)}`
		: converted
			? `${artifacts.length} files ready`
			: `${formatFileSize(input)} → ${formatFileSize(size)} (WOFF2)`;
	return (
		<section
			ref={resultsRef}
			tabIndex={-1}
			className={classes.results}
			aria-label={converted ? 'Conversion results' : 'Optimization results'}
		>
			<ResultsTable
				artifacts={artifacts}
				title={title}
				description={description}
				onDownload={workbench.downloadArtifact}
				onDownloadAll={workbench.downloadAll}
				isCreatingZip={workbench.isCreatingZip}
				verification={
					!converted &&
					single &&
					woff2?.inspection && (
						<Proof
							source={single}
							result={woff2.inspection}
							text={
								output.characters.mode === 'text'
									? output.characters.text
									: undefined
							}
						/>
					)
				}
			/>
		</section>
	);
}

function ExportSettings({
	workbench,
}: {
	workbench: ComponentProps<typeof WebfontOptions>['workbench'] &
		Pick<
			Workbench,
			| 'readySources'
			| 'preset'
			| 'stopProcessing'
			| 'processFiles'
			| 'isStopping'
			| 'progress'
		>;
}) {
	const { readySources, preset, output, isProcessing } = workbench;
	const converted = preset === 'converter';
	const formats = selectedFormats(output.formats);
	const actionLabel =
		converted && formats.length === 1
			? `Convert to ${formats[0].toUpperCase()}`
			: (converted ? 'Convert font' : 'Create webfont') +
				(readySources.length > 1 ? 's' : '');
	const invalidPath =
		!converted && output.includeCss && /[\s"'()\\]/u.test(output.path.trim());
	return (
		<>
			<section className={classes.settings}>
				{converted ? (
					<FormatSelector
						formats={output.formats}
						onChange={(format, checked) =>
							workbench.updateOutput({
								...output,
								formats: { ...output.formats, [format]: checked },
							})
						}
						disabled={isProcessing}
					/>
				) : (
					<WebfontOptions workbench={workbench} invalidPath={invalidPath} />
				)}
			</section>
			<div className={classes.actionBar}>
				<Button
					className={classes.primaryAction}
					size="md"
					leftSection={isProcessing && <IconPlayerStop size={18} aria-hidden />}
					onClick={
						isProcessing ? workbench.stopProcessing : workbench.processFiles
					}
					disabled={
						workbench.isStopping ||
						(!isProcessing &&
							(workbench.isInspecting || !formats.length || invalidPath))
					}
				>
					{workbench.isStopping
						? 'Stopping…'
						: isProcessing
							? preset === 'optimizer'
								? 'Stop optimization'
								: 'Stop conversion'
							: actionLabel}
				</Button>
			</div>
			{isProcessing && (
				<Stack gap={6}>
					<Progress
						value={workbench.progress.value}
						aria-label={workbench.progress.text}
					/>
					<Text size="xs" className={classes.supportingText}>
						{workbench.progress.text}
					</Text>
				</Stack>
			)}
		</>
	);
}

export function ExportPanel({
	workbench,
}: {
	workbench: ComponentProps<typeof ExportSettings>['workbench'] &
		ComponentProps<typeof DownloadResults>['workbench'] &
		Pick<Workbench, 'familyErrors' | 'hasResults'>;
}) {
	const { readySources, hasResults } = workbench;
	const converted = workbench.preset === 'converter';
	const failures = converted
		? readySources.flatMap((s) =>
				s.error ? [`${s.file.name}: ${s.error}`] : [],
			)
		: workbench.families.flatMap((f) =>
				Object.hasOwn(workbench.familyErrors, f.id)
					? [`${f.name}: ${workbench.familyErrors[f.id]}`]
					: [],
			);
	return (
		<>
			<VisuallyHidden role="status" aria-atomic="true">
				{hasResults ? 'Your download is ready.' : ''}
			</VisuallyHidden>
			{!hasResults && <ExportSettings workbench={workbench} />}
			{failures.length > 0 && (
				<Alert
					color="red"
					role="alert"
					title={
						converted
							? 'Some fonts couldn’t be converted'
							: 'Some fonts couldn’t be optimized'
					}
				>
					{failures.map((message) => (
						<Text key={message} size="sm">
							{message}
						</Text>
					))}
				</Alert>
			)}
			{hasResults && <DownloadResults workbench={workbench} />}
		</>
	);
}
