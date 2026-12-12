import {
	Button,
	Group,
	Stack,
	Text,
	Title,
	VisuallyHidden,
} from '@mantine/core';
import { IconDownload } from '@tabler/icons-react';
import { type ReactNode, useState } from 'react';

import classes from './FontWorkbench.module.css';
import type { FontArtifact } from './model';
import { formatFileSize } from './utils';

interface ResultsTableProps {
	artifacts: FontArtifact[];
	title: string;
	description: string;
	onDownload: (artifact: FontArtifact) => void;
	onDownloadAll: () => void;
	isCreatingZip?: boolean;
	summary?: string;
	directDownload?: boolean;
	verification?: ReactNode;
}

export const ResultsTable = ({
	artifacts,
	title,
	description,
	onDownload,
	onDownloadAll,
	isCreatingZip = false,
	summary,
	directDownload,
	verification,
}: ResultsTableProps) => {
	const [expanded, setExpanded] = useState(false);
	const [open, setOpen] = useState(false);
	if (artifacts.length === 0) {
		return null;
	}
	const previewLimit = 10;
	const visibleArtifacts = expanded
		? artifacts
		: artifacts.slice(0, previewLimit);
	const hiddenCount = Math.max(0, artifacts.length - previewLimit);

	const direct =
		directDownload && artifacts.length === 1 ? artifacts[0] : undefined;
	const files = open && (
		<>
			<ul className={classes.resultsList}>
				{visibleArtifacts.map((artifact) => (
					<li
						key={`${artifact.familyId ?? artifact.sourceId}-${artifact.filename}`}
					>
						<div>
							<Text size="sm" fw={500}>
								{artifact.filename}
							</Text>
							<Text size="sm" mt={4} className={classes.supportingText}>
								{artifact.format === 'license'
									? 'TXT'
									: artifact.format.toUpperCase()}{' '}
								· {formatFileSize(artifact.data.byteLength)}
							</Text>
						</div>
						<Button
							variant="outline"
							size="md"
							leftSection={<IconDownload size={15} aria-hidden />}
							onClick={() => onDownload(artifact)}
							disabled={isCreatingZip}
						>
							Download
							<VisuallyHidden> {artifact.filename}</VisuallyHidden>
						</Button>
					</li>
				))}
			</ul>
			{hiddenCount > 0 && (
				<Button
					variant="subtle"
					size="compact-sm"
					className={classes.showMore}
					onClick={() => setExpanded((current) => !current)}
				>
					{expanded
						? 'Show fewer files'
						: `Show ${hiddenCount} more ${hiddenCount === 1 ? 'file' : 'files'}`}
				</Button>
			)}
		</>
	);
	return (
		<Stack gap="md">
			<Group
				justify="space-between"
				align="flex-start"
				className={classes.download}
			>
				<div className={classes.filenameCell}>
					<Title order={2} size="h3">
						{title}
					</Title>
					<Text size="sm" mt={4} className={classes.supportingText}>
						{direct
							? `${direct.filename} · ${formatFileSize(direct.data.byteLength)}`
							: description}
					</Text>
					{summary && (
						<Text size="sm" mt={4} className={classes.supportingText}>
							{summary}
						</Text>
					)}
				</div>
				<Button
					leftSection={<IconDownload size={17} aria-hidden="true" />}
					onClick={direct ? () => onDownload(direct) : onDownloadAll}
					loading={isCreatingZip}
				>
					{direct ? `Download ${direct.format.toUpperCase()}` : 'Download ZIP'}
				</Button>
			</Group>

			{!direct && (
				<div>
					{verification}
					<details
						className={classes.individual}
						onToggle={(event) => setOpen(event.currentTarget.open)}
					>
						<summary>Individual files ({artifacts.length})</summary>
						{files}
					</details>
				</div>
			)}
		</Stack>
	);
};
