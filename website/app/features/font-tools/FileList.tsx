import '@mantine/core/styles/Table.css';

import { Button, Group, Stack, Table, Text, Title } from '@mantine/core';
import { IconX } from '@tabler/icons-react';
import { useRef, useState } from 'react';

import { DisclosureSummary } from '@/design-system/controls/DisclosureSummary';
import { IconAction } from '@/design-system/controls/IconAction';
import classes from './FontWorkbench.module.css';
import type { FontSourceEntry } from './model';
import { formatFileSize } from './utils';

interface FileListProps {
	sources: FontSourceEntry[];
	onRemove: (id: number) => void;
	onClear: () => void;
	onFocusFallback: () => void;
	disabled?: boolean;
}

const SOURCE_PREVIEW_LIMIT = 5;

const sourceFormat = (filename: string): string =>
	(filename.split('.').pop() ?? 'Unknown').toUpperCase();

const sourceIdentity = (source: FontSourceEntry): string | undefined => {
	const face = source.inspection;
	if (!face) {
		return undefined;
	}

	if (face.axes.length > 0) {
		const variableRange =
			typeof face.weight === 'number'
				? ''
				: ` ${face.weight.min}–${face.weight.max}`;
		return `${face.familyName} · Variable${variableRange}`;
	}

	const faceName = face.subfamilyName || face.style;
	return `${face.familyName} · ${faceName} ${face.weight}`;
};

interface SourceTableProps {
	expanded: boolean;
	onToggleExpanded: () => void;
	sources: FontSourceEntry[];
	onRemove: (id: number) => void;
	disabled: boolean;
}

export const buildDuplicateFilenameLabels = (
	sources: FontSourceEntry[],
): ReadonlyMap<number, string> => {
	const groups = new Map<string, FontSourceEntry[]>();
	for (const source of sources) {
		const filename = source.file.name.normalize('NFC').toLowerCase();
		const group = groups.get(filename) ?? [];
		group.push(source);
		groups.set(filename, group);
	}

	const labels = new Map<number, string>();
	for (const group of groups.values()) {
		if (group.length < 2) {
			continue;
		}
		for (const [index, source] of group.entries()) {
			labels.set(source.id, `, duplicate ${index + 1} of ${group.length}`);
		}
	}
	return labels;
};

const SourceTable = ({
	sources,
	onRemove,
	disabled,
	expanded,
	onToggleExpanded,
}: SourceTableProps) => {
	const visibleSources = expanded
		? sources
		: sources.slice(0, SOURCE_PREVIEW_LIMIT);
	const hiddenCount = sources.length - SOURCE_PREVIEW_LIMIT;
	const duplicateFilenameLabels = buildDuplicateFilenameLabels(sources);

	return (
		<>
			<Table verticalSpacing="sm">
				<Table.Thead>
					<Table.Tr>
						<Table.Th>Filename</Table.Th>
						<Table.Th className={classes.secondaryColumn}>Format</Table.Th>
						<Table.Th className={classes.secondaryColumn}>Size</Table.Th>
						<Table.Th aria-label="Actions" />
					</Table.Tr>
				</Table.Thead>
				<Table.Tbody>
					{visibleSources.map((source) => {
						const identity = sourceIdentity(source);

						return (
							<Table.Tr key={source.id}>
								<Table.Td className={classes.filenameCell}>
									<Text fw={500}>{source.file.name}</Text>
									{identity && (
										<Text size="xs" mt={4} className={classes.supportingText}>
											{identity}
										</Text>
									)}
									<Text
										size="xs"
										mt={4}
										className={`${classes.mobileMetadata} ${classes.supportingText}`}
									>
										{sourceFormat(source.file.name)} ·{' '}
										{formatFileSize(source.file.size)}
									</Text>
									{source.error && (
										<Text
											size="xs"
											className={classes.errorText}
											mt={4}
											role="alert"
										>
											{source.error}
										</Text>
									)}
									{!source.inspection && !source.error && (
										<Text size="xs" mt={4} className={classes.supportingText}>
											Reading metadata…
										</Text>
									)}
								</Table.Td>
								<Table.Td className={classes.secondaryColumn}>
									{sourceFormat(source.file.name)}
								</Table.Td>
								<Table.Td className={classes.secondaryColumn}>
									{formatFileSize(source.file.size)}
								</Table.Td>
								<Table.Td ta="right">
									<IconAction
										color="red"
										icon={<IconX size={18} aria-hidden />}
										label={`Remove ${source.file.name}${duplicateFilenameLabels.get(source.id) ?? ''}`}
										onClick={() => onRemove(source.id)}
										disabled={disabled}
									/>
								</Table.Td>
							</Table.Tr>
						);
					})}
				</Table.Tbody>
			</Table>
			{hiddenCount > 0 && (
				<Button
					variant="subtle"
					size="compact-sm"
					className={classes.showMore}
					onClick={onToggleExpanded}
				>
					{expanded
						? 'Show fewer files'
						: `Show ${hiddenCount} more ${hiddenCount === 1 ? 'file' : 'files'}`}
				</Button>
			)}
		</>
	);
};

export const FileList = ({
	sources,
	onRemove,
	onClear,
	onFocusFallback,
	disabled = false,
}: FileListProps) => {
	const titleRef = useRef<HTMLHeadingElement>(null);
	const [open, setOpen] = useState(false);
	const [expanded, setExpanded] = useState(false);
	const totalSize = sources.reduce(
		(total, source) => total + source.file.size,
		0,
	);
	const unreadable = sources.filter(
		(source) => !source.inspection && source.error,
	).length;
	const reading = sources.filter(
		(source) => !source.inspection && !source.error,
	).length;
	const ready = sources.length - unreadable - reading;
	const collapsed = ready === sources.length;

	function removeSource(id: number) {
		onRemove(id);
		// When the last row disappears, focus the file picker instead.
		requestAnimationFrame(() => {
			if (titleRef.current) {
				titleRef.current.focus();
			} else {
				onFocusFallback();
			}
		});
	}

	const list = (
		<Stack
			gap="sm"
			className={collapsed ? classes.sourceDetailsContent : undefined}
		>
			<Group justify={collapsed ? 'flex-end' : 'space-between'}>
				{!collapsed && (
					<div>
						<Title
							ref={titleRef}
							order={2}
							size="h3"
							tabIndex={-1}
							className={classes.fileListTitle}
						>
							Font files
						</Title>
						<Text size="sm" mt={4} className={classes.supportingText}>
							<span>
								{sources.length} {sources.length === 1 ? 'file' : 'files'} ·{' '}
								{formatFileSize(totalSize)}
							</span>
							<span
								className={classes.batchStatus}
								data-state={unreadable ? 'warning' : 'reading'}
							>
								{ready > 0 && ` · ${ready} ready`}
								{reading > 0 &&
									` · Reading ${reading} ${reading === 1 ? 'file' : 'files'}…`}
								{unreadable > 0 && ` · ${unreadable} unreadable`}
							</span>
						</Text>
					</div>
				)}
				<Button
					variant="subtle"
					color="red"
					onClick={onClear}
					disabled={disabled}
				>
					Remove all files
				</Button>
			</Group>
			<SourceTable
				sources={sources}
				onRemove={removeSource}
				disabled={disabled}
				expanded={expanded}
				onToggleExpanded={() => setExpanded((current) => !current)}
			/>
		</Stack>
	);
	if (!collapsed) {
		return list;
	}
	return (
		<details
			className={classes.sourceDetails}
			onToggle={(event) => setOpen(event.currentTarget.open)}
		>
			<DisclosureSummary>
				Manage files{' '}
				<span className={classes.supportingText}>
					· {formatFileSize(totalSize)}
				</span>
			</DisclosureSummary>
			{open && list}
		</details>
	);
};
