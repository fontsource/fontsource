import { Alert } from '@mantine/core';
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
	useRef,
} from 'react';
import { Link } from 'react-router';

import { FileList } from './FileList';
import { FileUpload } from './FileUpload';
import classes from './FontWorkbench.module.css';
import { LazyPanel } from './LazyPanel';
import type { useCatalogFont } from './useCatalogFont';
import type { Workbench } from './useFontWorkbench';
import { ExportMode, SourceSelector } from './WorkbenchSelectors';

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

export function WorkbenchView({
	workbench,
	face,
	catalog,
	example,
	sampleStatus,
	sponsor,
	children,
}: {
	workbench: Workbench;
	face: string | null | undefined;
	catalog?: ReturnType<typeof useCatalogFont>;
	example?: () => void;
	sampleStatus?: 'loading' | 'failed';
	sponsor?: ReactNode;
	children: ReactNode;
}) {
	const { opening, problem, retry } = catalog ?? {};
	const {
		readySources,
		current,
		sources,
		preview,
		setPreview,
		isProcessing,
		isInspecting,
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

	function subset(text: string) {
		workbench.selectCharacters(text);
		requestAnimationFrame(exportColumn.focus);
	}
	function remove() {
		catalog?.clearCatalog();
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
									catalog?.clearCatalog();
								}}
								disabled={!mounted}
							>
								Cancel
							</button>
						</div>
					) : current ? (
						<SourceSelector
							readySources={readySources}
							current={current}
							preview={preview}
							setPreview={setPreview}
						/>
					) : (
						<header className={classes.heading}>{children}</header>
					)}
					<FileUpload
						id={pickerId}
						onDrop={(files) => {
							if (!sources.length) {
								catalog?.clearCatalog();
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
						{example && (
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
						)}{' '}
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
								catalog?.clearCatalog();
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
				{sponsor}
			</div>
			{current && (
				<section
					aria-label="Export"
					ref={exportColumn.ref}
					data-sticky={exportColumn.sticky}
					tabIndex={-1}
					className={classes.export}
				>
					<WorkbenchExport
						workbench={workbench}
						disabled={disabled}
						focus={exportColumn.focus}
					>
						<LazyPanel
							name="export settings"
							load={async () => (await import('./ExportPanel')).ExportPanel}
							panelProps={{ workbench }}
						/>
					</WorkbenchExport>
				</section>
			)}
		</section>
	);
}

export function WorkbenchExport({
	workbench,
	disabled,
	focus,
	children,
}: {
	workbench: Workbench;
	disabled: boolean;
	focus?: () => void;
	children: ReactNode;
}) {
	const { hasResults, preset: mode, changeMode } = workbench;
	return (
		<>
			{!hasResults && (
				<ExportMode mode={mode} changeMode={changeMode} disabled={disabled} />
			)}
			{children}
			{hasResults && (
				<button
					type="button"
					className={classes.link}
					disabled={workbench.isCreatingZip}
					onClick={() => {
						changeMode(mode);
						if (focus) {
							requestAnimationFrame(focus);
						}
					}}
				>
					Edit export settings
				</button>
			)}
		</>
	);
}
