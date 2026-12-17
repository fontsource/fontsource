import { Select } from '@mantine/core';
import { useMemo } from 'react';

import { SegmentedField } from '@/design-system/controls/SegmentedField';
import { buildDuplicateFilenameLabels } from './FileList';
import classes from './FontWorkbench.module.css';
import type { FontToolPreset, InspectedSource } from './model';
import type { Workbench } from './useFontWorkbench';
import { formatFileSize } from './utils';

export function ExportMode({
	mode,
	changeMode,
	disabled,
}: {
	mode: FontToolPreset;
	changeMode: (mode: FontToolPreset) => void;
	disabled: boolean;
}) {
	return (
		<SegmentedField<FontToolPreset>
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
	);
}

export function SourceSelector({
	readySources,
	current,
	preview,
	setPreview,
}: Pick<Workbench, 'readySources' | 'preview' | 'setPreview'> & {
	current: InspectedSource;
}) {
	const duplicates = useMemo(
		() => buildDuplicateFilenameLabels(readySources),
		[readySources],
	);
	if (readySources.length === 1) {
		return (
			<div className={classes.identity}>
				<h1>{current.registry?.family ?? current.inspection.familyName}</h1>
				<p>
					{current.file.name} <span>· {formatFileSize(current.file.size)}</span>
				</p>
			</div>
		);
	}
	return (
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
	);
}
