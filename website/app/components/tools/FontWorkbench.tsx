import sampleUrl from '@fontsource-variable/ibm-plex-sans/files/ibm-plex-sans-latin-wght-normal.woff2?url';
import { Alert, SegmentedControl, Select } from '@mantine/core';
import {
	useElementSize,
	useMergedRef,
	useMounted,
	useViewportSize,
} from '@mantine/hooks';
import { IconLock, IconX } from '@tabler/icons-react';
import {
	type ReactNode,
	useCallback,
	useId,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from 'react';
import { Link } from 'react-router';

import { CarbonAd } from '@/components/CarbonAd';
import { useCatalogFont } from '@/hooks/useCatalogFont';
import { useFontWorkbench } from '@/hooks/useFontWorkbench';
import { buildDuplicateFilenameLabels, FileList } from './FileList';
import { FileUpload } from './FileUpload';
import classes from './FontWorkbench.module.css';
import { useFace } from './fonts';
import { LazyPanel } from './LazyPanel';
import type { CatalogRequest, FontToolPreset } from './model';
import { formatFileSize } from './utils';

// Either column can grow past the viewport. Keep room for the 24px inset
// at both ends, and keep the active control in view if its column unpins.
function useStickyColumn<T extends HTMLElement>(viewportHeight: number) {
	const element = useRef<T>(null);
	const { ref: measure, height } = useElementSize<T>();
	const ref = useMergedRef(element, measure);
	const sticky = height > 0 && height + 48 <= viewportHeight;
	useLayoutEffect(() => {
		const active = document.activeElement;
		if (!sticky && active && element.current?.contains(active)) {
			active.scrollIntoView({ block: 'nearest', behavior: 'instant' });
		}
	}, [sticky]);

	return { ref, sticky, focus: () => element.current?.focus() };
}

interface Props {
	initialPreset?: FontToolPreset;
	initial: CatalogRequest;
	children: ReactNode;
}

export function FontWorkbench({ initialPreset, initial, children }: Props) {
	const workbench = useFontWorkbench(initialPreset);
	const {
		hasResults,
		readySources,
		current,
		sources,
		preview,
		setPreview,
		isProcessing,
		isInspecting,
		preset: mode,
		changeMode,
	} = workbench;

	// A forwarded ref replaces react-dropzone's own keyboard target.
	const pickerId = useId();
	const focusPicker = useCallback(
		() => document.getElementById(pickerId)?.focus(),
		[pickerId],
	);
	const focusAfterCancel = useRef(false);
	const { height } = useViewportSize();
	const sourceColumn = useStickyColumn<HTMLDivElement>(height);
	const exportColumn = useStickyColumn<HTMLElement>(height);
	const { opening, problem, retry, clearCatalog } = useCatalogFont(
		initial,
		workbench,
	);
	const duplicates = useMemo(
		() => buildDuplicateFilenameLabels(readySources),
		[readySources],
	);
	const face = useFace(current?.file);
	const [sampleStatus, setSampleStatus] = useState<'loading' | 'failed'>();
	const sampleRequest = useRef<AbortController | null>(null);
	// History navigation can open a catalog font while the example is in flight.
	useLayoutEffect(() => {
		if (!opening) {
			return () => sampleRequest.current?.abort();
		}
	}, [opening]);
	const mounted = useMounted();
	const disabled =
		!mounted ||
		isProcessing ||
		isInspecting ||
		!!opening ||
		sampleStatus === 'loading';
	// Navigation can resolve before React commits the enabled picker.
	useLayoutEffect(() => {
		if (!disabled && focusAfterCancel.current) {
			focusAfterCancel.current = false;
			if (document.activeElement === document.body) {
				focusPicker();
			}
		}
	}, [disabled, focusPicker]);

	async function example() {
		clearCatalog();
		const request = new AbortController();
		sampleRequest.current = request;
		setSampleStatus('loading');
		try {
			const [response, { default: license }] = await Promise.all([
				fetch(sampleUrl, { signal: request.signal }),
				import('@fontsource-variable/ibm-plex-sans/LICENSE?raw'),
			]);
			if (!response.ok) {
				throw new Error('Example unavailable');
			}
			const bytes = await response.blob();
			if (!request.signal.aborted) {
				await workbench.addFiles(
					[new File([bytes], 'ibm-plex-sans-latin.woff2')],
					{ family: 'IBM Plex Sans', license },
				);
			}
			setSampleStatus(undefined);
		} catch {
			setSampleStatus(request.signal.aborted ? undefined : 'failed');
		}
	}
	function subset(text: string) {
		workbench.selectCharacters(text);
		requestAnimationFrame(exportColumn.focus);
	}
	function remove() {
		clearCatalog();
		workbench.clearAll();
		requestAnimationFrame(focusPicker);
	}
	return (
		<section className={classes.workspace}>
			<div
				className={classes.files}
				ref={current ? sourceColumn.ref : undefined}
				data-sticky={!!current && sourceColumn.sticky}
			>
				<div
					className={classes.source}
					data-loaded={sources.length > 0 || undefined}
				>
					{opening ? (
						<div className={classes.identity}>
							<h1>{opening.family}</h1>
							<p role="status">Opening the original font…</p>
							<button
								type="button"
								className={classes.link}
								onClick={() => {
									focusAfterCancel.current = true;
									clearCatalog();
								}}
								disabled={!mounted}
							>
								Cancel
							</button>
						</div>
					) : current ? (
						readySources.length > 1 ? (
							<div className={classes.batch}>
								<h1>{readySources.length} fonts</h1>
								<Select
									aria-label="File to preview"
									allowDeselect={false}
									value={String(current.id)}
									data={readySources.map((source) => ({
										value: String(source.id),
										label: source.file.name + (duplicates.get(source.id) ?? ''),
									}))}
									onChange={(id) => {
										if (id !== null) {
											setPreview({
												id: Number(id),
												size: preview.size,
												text: preview.text,
											});
										}
									}}
								/>
							</div>
						) : (
							<div className={classes.identity}>
								<h1>
									{current.registry?.family ?? current.inspection.familyName}
								</h1>
								<p>
									{current.file.name}{' '}
									<span>· {formatFileSize(current.file.size)}</span>
								</p>
							</div>
						)
					) : (
						<header className={classes.heading}>{children}</header>
					)}
					<FileUpload
						id={pickerId}
						onDrop={(files) => {
							if (!sources.length) {
								clearCatalog();
							}
							void workbench.addFiles(files);
						}}
						onReject={workbench.rejectFiles}
						compact={sources.length > 0}
						disabled={disabled}
					/>
					{current && sources.length === 1 && (
						<button
							type="button"
							className={classes.remove}
							disabled={disabled}
							onClick={remove}
							aria-label={`Remove ${current.file.name}`}
							title="Remove file"
						>
							<IconX size={18} aria-hidden />
						</button>
					)}
				</div>
				{!sources.length && (
					<div className={classes.hints}>
						<span>
							<IconLock size={16} aria-hidden />
							Your files stay on this device.
						</span>
						<button
							type="button"
							disabled={disabled}
							onClick={example}
							className={classes.link}
						>
							{sampleStatus === 'failed'
								? 'Couldn’t load the example. Try again'
								: sampleStatus === 'loading'
									? 'Opening…'
									: 'Try an example'}
						</button>
						<Link className={classes.link} to="/">
							Browse fonts
						</Link>
					</div>
				)}
				{(sources.length > 1 || (sources.length === 1 && !current)) && (
					<FileList
						sources={sources}
						onRemove={(id) => {
							workbench.removeSource(id);
							if (sources.find((s) => s.id === id)?.registry) {
								clearCatalog();
							}
						}}
						onClear={remove}
						onFocusFallback={focusPicker}
						disabled={disabled}
					/>
				)}
				{problem && (
					<Alert color="red" role="alert">
						{problem}{' '}
						{retry && (
							<button type="button" className={classes.link} onClick={retry}>
								Try again
							</button>
						)}
					</Alert>
				)}
				{workbench.projectError && (
					<Alert role="alert" color="red">
						{workbench.projectError}
					</Alert>
				)}
				{workbench.projectNotice && (
					<p role="status">{workbench.projectNotice}</p>
				)}
				{current &&
					(face !== undefined ? (
						<LazyPanel
							key={current.id}
							name="the preview"
							load={async () => (await import('./Inspect')).Inspect}
							panelProps={{
								font: { ...current, face },
								onSubset: subset,
								workbench,
								disabled,
							}}
						/>
					) : (
						<p role="status">Loading preview…</p>
					))}
				<CarbonAd
					key={`${sources.length}:${preview.id}:${mode}:${hasResults}`}
					layout="horizontal"
					slotClassName={classes.sponsor}
				/>
			</div>
			{current && (
				<section
					aria-label="Export"
					ref={exportColumn.ref}
					data-sticky={exportColumn.sticky}
					tabIndex={-1}
					className={classes.export}
				>
					{!hasResults && (
						<SegmentedControl<FontToolPreset>
							fullWidth
							value={mode}
							aria-label="Export type"
							disabled={disabled}
							data={[
								{ value: 'optimizer', label: 'Webfont' },
								{ value: 'converter', label: 'Convert' },
							]}
							onChange={changeMode}
						/>
					)}
					<LazyPanel
						name="export settings"
						load={async () => (await import('./ExportPanel')).ExportPanel}
						panelProps={{ workbench }}
					/>
					{hasResults && (
						<button
							type="button"
							className={classes.link}
							disabled={workbench.isCreatingZip}
							onClick={() => {
								changeMode(mode);
								requestAnimationFrame(exportColumn.focus);
							}}
						>
							Edit export settings
						</button>
					)}
				</section>
			)}
		</section>
	);
}
